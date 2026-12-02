import {
  classifyFlight,
  dedupInFlight,
  getCachedFlight,
  isCacheFresh,
  isRateLimited,
  markRateLimited,
  setCachedFlight,
  type CacheEntry,
  type CacheStore,
} from "./flight-api-cache"

import { normalizeFlightStatus } from "../../shared/utils/flight-status"
import { AIRPORT_TIMEZONES } from "./airport-timezones"

const AERODATABOX_HOST = "aerodatabox.p.rapidapi.com"

/**
 * Bumped whenever lookupFlightLegs()'s query semantics change in a way that may yield a
 * different response for the same (flightNumber, flightDate). The flights.get endpoint
 * opportunistically re-fetches any row with a lower version.
 *
 * Version history:
 *   1 — added ?dateLocalRole=Departure to disambiguate flights crossing midnight UTC.
 *   2 — cache and return every leg of a multi-leg flight number.
 */
export const FLIGHT_LOOKUP_SCHEMA_VERSION = 2

interface AeroDataBoxAirport {
  iata?: string
  icao?: string
  name?: string
  shortName?: string
  municipalityName?: string
  location?: { lat?: number; lon?: number }
  timeZone?: string
}

interface AeroDataBoxTime {
  local?: string
  utc?: string
}

interface AeroDataBoxLeg {
  airport?: AeroDataBoxAirport
  scheduledTime?: AeroDataBoxTime
  /** The airline's latest gate time. Confirmed fact once flown, a revised estimate before that. */
  revisedTime?: AeroDataBoxTime
  /** Wheels up / wheels down, so a runway time rather than a gate one. */
  runwayTime?: AeroDataBoxTime
  terminal?: string
  gate?: string
}

export interface AeroDataBoxFlight {
  airline?: { name?: string }
  flight?: { number?: string; iataNumber?: string }
  departure?: AeroDataBoxLeg
  arrival?: AeroDataBoxLeg
  status?: string
}

export interface DerivedFlightFields {
  departureDate: string | null
  arrivalDate: string | null
  /** Full local-time strings as reported by the airline API, e.g. "2026-08-16 18:55+07:00". */
  departureTimeLocal: string | null
  arrivalTimeLocal: string | null
  departureAirportLat: number | null
  departureAirportLng: number | null
  arrivalAirportLat: number | null
  arrivalAirportLng: number | null
  departureAirportName: string | null
  arrivalAirportName: string | null
}

/**
 * Pull local-time dates and airport coordinates from a stored AeroDataBox response.
 * Returns nulls for anything missing — older rows or rows where the API was unavailable
 * during creation simply won't have these fields populated.
 */
export function deriveFlightFields(raw: unknown): DerivedFlightFields {
  const flight = raw as AeroDataBoxFlight | null
  const dep = flight?.departure
  const arr = flight?.arrival
  return {
    departureDate: dep?.scheduledTime?.local?.slice(0, 10) ?? null,
    arrivalDate: arr?.scheduledTime?.local?.slice(0, 10) ?? null,
    departureTimeLocal: dep?.scheduledTime?.local ?? null,
    arrivalTimeLocal: arr?.scheduledTime?.local ?? null,
    departureAirportLat: dep?.airport?.location?.lat ?? null,
    departureAirportLng: dep?.airport?.location?.lon ?? null,
    arrivalAirportLat: arr?.airport?.location?.lat ?? null,
    arrivalAirportLng: arr?.airport?.location?.lon ?? null,
    departureAirportName: dep?.airport?.name ?? dep?.airport?.shortName ?? null,
    arrivalAirportName: arr?.airport?.name ?? arr?.airport?.shortName ?? null,
  }
}

export interface FlightTimeZones {
  /** IANA zone the departure time reads in, e.g. "Asia/Tokyo". Null when unknown. */
  departureTimeZone: string | null
  arrivalTimeZone: string | null
}

function airportZone(leg: AeroDataBoxLeg | undefined, iata: string | null): string | null {
  return (
    leg?.airport?.timeZone ?? (iata ? AIRPORT_TIMEZONES[iata.toUpperCase()] : undefined) ?? null
  )
}

/**
 * Each end's time zone, so a flight's times show in the airport's local time
 * rather than the viewer's. The stored API response wins; the airport map
 * covers rows without one, such as Flighty imports.
 */
export function flightTimeZones(
  raw: unknown,
  departureAirport: string | null,
  arrivalAirport: string | null,
): FlightTimeZones {
  const flight = raw as AeroDataBoxFlight | null
  return {
    departureTimeZone: airportZone(flight?.departure, departureAirport),
    arrivalTimeZone: airportZone(flight?.arrival, arrivalAirport),
  }
}

/** A stored flight as the client receives it: zones attached, raw API response dropped. */
export function withFlightTimeZones<
  T extends {
    rawApiResponse: unknown
    departureAirport: string | null
    arrivalAirport: string | null
  },
>(row: T): Omit<T, "rawApiResponse"> & FlightTimeZones {
  const { rawApiResponse, ...rest } = row
  return { ...rest, ...flightTimeZones(rawApiResponse, row.departureAirport, row.arrivalAirport) }
}

export interface FlightLookupResult {
  airline: string | null
  departureAirport: string | null
  arrivalAirport: string | null
  scheduledDepartureTime: Date | null
  actualDepartureTime: Date | null
  scheduledArrivalTime: Date | null
  actualArrivalTime: Date | null
  terminal: string | null
  gate: string | null
  status: string
  rawApiResponse: Record<string, unknown>
}

function toDate(utc: string | undefined): Date | null {
  return utc ? new Date(utc) : null
}

function scheduledInstant(leg: AeroDataBoxLeg | undefined): Date | null {
  return toDate(leg?.scheduledTime?.utc)
}

/**
 * The best reading of what the leg did, preferring the airline's revised gate time
 * over the runway time.
 *
 * `predictedTime` is deliberately not consulted, because that one is the API's own
 * forecast rather than anything the airline reported.
 *
 * Two known imprecisions, both narrower than the bug this replaced. `revisedTime` is
 * the airline's estimate until the flight has actually operated, so a future leg can
 * report a delay that has not happened yet. And `runwayTime` measures the runway, not
 * the gate, so falling back to it on one end only makes `blockMinutes` gate-to-runway
 * and understates it by the taxi. Gating on flight status would fix the first.
 */
function actualInstant(leg: AeroDataBoxLeg | undefined): Date | null {
  return toDate(leg?.revisedTime?.utc ?? leg?.runwayTime?.utc)
}

function parseFlightResponse(flight: AeroDataBoxFlight): FlightLookupResult {
  return {
    airline: flight.airline?.name ?? null,
    departureAirport: flight.departure?.airport?.iata ?? null,
    arrivalAirport: flight.arrival?.airport?.iata ?? null,
    scheduledDepartureTime: scheduledInstant(flight.departure),
    actualDepartureTime: actualInstant(flight.departure),
    scheduledArrivalTime: scheduledInstant(flight.arrival),
    actualArrivalTime: actualInstant(flight.arrival),
    terminal: flight.departure?.terminal ?? null,
    gate: flight.departure?.gate ?? null,
    status: normalizeFlightStatus(flight.status),
    rawApiResponse: flight as unknown as Record<string, unknown>,
  }
}

/**
 * The legs a cache entry holds. Entries written before version 2 hold a single
 * leg object rather than an array; the stale and past fallbacks still serve them.
 */
function cachedLegs(response: CacheEntry["response"]): FlightLookupResult[] {
  if (!response) return []
  const legs = Array.isArray(response) ? response : [response]
  return legs.map((leg) => parseFlightResponse(leg as AeroDataBoxFlight))
}

export interface LookupOptions {
  /** Override the cache store (test injection or memory-only mode). */
  store?: CacheStore
  /** Override the HTTP fetcher (test injection). Defaults to Nitro's $fetch. */
  fetchImpl?: typeof $fetch
  /** Override the clock — defaults to new Date(). */
  now?: () => Date
  /** Skip the cache and always hit the API. Result still writes through. */
  bypassCache?: boolean
}

/**
 * Look up every leg a flight number flies on a date, in the API's order. One
 * number can fly several legs (AK179 is KIX → TPE → KUL), and the API returns
 * one entry per leg.
 *
 * Returns [] when the flight is unknown, the API key is unset, or the API is
 * unavailable. See ./flight-api-cache.ts for the caching strategy.
 */
export async function lookupFlightLegs(
  flightNumber: string,
  flightDate: string,
  opts: LookupOptions = {},
): Promise<FlightLookupResult[]> {
  const now = opts.now ?? (() => new Date())
  const cacheKey = `${flightNumber}|${flightDate}`

  // Cache I/O is fail-soft: a flight_api_cache outage degrades to "cache miss"
  // rather than breaking lookups. The API still answers; we just don't dedupe.
  const safeGetCache = async () => {
    try {
      return await getCachedFlight(flightNumber, flightDate, { store: opts.store })
    } catch (err) {
      console.warn("flight_api_cache read failed:", err)
      return null
    }
  }
  const safeSetCache = async (entry: Parameters<typeof setCachedFlight>[2]) => {
    try {
      await setCachedFlight(flightNumber, flightDate, entry, { store: opts.store })
    } catch (err) {
      console.warn("flight_api_cache write failed:", err)
    }
  }

  // The API saying "no such flight". For a past leg we already hold an answer
  // for, that is the API ageing the flight out, not a correction: keep the last
  // good response and restamp it so it reads as final and is never asked again.
  const recordNotFound = async (): Promise<FlightLookupResult[]> => {
    if (classifyFlight(flightDate, now()) === "past") {
      const previous = await safeGetCache()
      if (previous?.response) {
        await safeSetCache({ ...previous, fetchedAt: now() })
        return cachedLegs(previous.response)
      }
    }
    await safeSetCache({
      response: null,
      notFound: true,
      fetchedAt: now(),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    return []
  }

  return dedupInFlight(cacheKey, async () => {
    // 1. Cache hit (positive or negative) within TTL — serve and skip API.
    if (!opts.bypassCache) {
      const cached = await safeGetCache()
      if (cached && isCacheFresh(cached, flightDate, FLIGHT_LOOKUP_SCHEMA_VERSION, now())) {
        return cachedLegs(cached.response)
      }
    }

    // 2. Rate-limit cooldown — don't hammer AeroDataBox. Serve stale cache if any.
    if (isRateLimited(now())) {
      const cached = opts.bypassCache ? await safeGetCache() : null
      if (cached?.response) return cachedLegs(cached.response)
      console.warn(`AeroDataBox cooldown active; skipping lookup for ${flightNumber} ${flightDate}`)
      return []
    }

    // 3. Live fetch.
    const apiKey = process.env.AERODATABOX_API_KEY
    if (!apiKey) {
      console.warn("AERODATABOX_API_KEY not set — flight lookup skipped")
      return []
    }

    const encoded = encodeURIComponent(flightNumber)
    // dateLocalRole=Departure: interpret flightDate as the departure airport's
    // local date. Without this, the API defaults to "Both" and may return the
    // previous-day occurrence when the flight crosses midnight UTC.
    const url = `https://${AERODATABOX_HOST}/flights/number/${encoded}/${flightDate}?dateLocalRole=Departure`
    const fetchImpl = opts.fetchImpl ?? $fetch

    let data: AeroDataBoxFlight[]
    try {
      const body: unknown = await fetchImpl(url, {
        headers: {
          "x-rapidapi-host": AERODATABOX_HOST,
          "x-rapidapi-key": apiKey,
        },
      })
      if (!Array.isArray(body)) throw new Error("AeroDataBox response is not a list of legs")
      data = body as AeroDataBoxFlight[]
    } catch (error: unknown) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404) return recordNotFound()
      if (status === 429) {
        markRateLimited(now())
        console.warn(`AeroDataBox 429 for ${flightNumber} ${flightDate}; cooling down 60s`)
      } else {
        console.error("AeroDataBox API error:", error)
      }
      // Best-effort: serve whatever we have, even if stale.
      const stale = await safeGetCache()
      return cachedLegs(stale?.response ?? null)
    }

    if (data.length === 0) {
      // Empty array is the API saying "no occurrence for this date" — treat
      // identically to a 404 so we don't ask again until the negative TTL.
      return recordNotFound()
    }

    await safeSetCache({
      response: data as unknown as Record<string, unknown>[],
      notFound: false,
      fetchedAt: now(),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })

    return data.map(parseFlightResponse)
  })
}
