import { airportCoordinates } from "./airport-coordinates"
import { countryByAlpha2 } from "./countries"
import { normalizeFlightStatus } from "./flight-status"
import {
  buildPassportHistory,
  haversineKm,
  type PassportFlight,
  type PassportVisitedCountry,
} from "./passport-history"

/**
 * The year-in-travel recap. Pure: the server feeds it rows, and the result is
 * also what a public share freezes as its snapshot — so it carries totals and
 * countries only, never dates, airports, flight numbers or names.
 */

export interface RecapTrip {
  id: string
  startDate: string
  /** Exclusive of the night: the last night is the one before `endDate`. */
  endDate: string
  countryCode: string | null
  status: string
  role: "owner" | "editor" | "viewer"
}

export interface RecapFlight extends PassportFlight {
  departureCountry: string | null
  arrivalCountry: string | null
}

export interface RecapInput {
  trips: RecapTrip[]
  flights: RecapFlight[]
  visitedCountries: PassportVisitedCountry[]
  /** Passport country; flights landing here are coming home, not visiting. */
  nationality: string | null
}

export interface YearRecap {
  year: number
  /** The year is still running, so this is "so far". */
  partial: boolean
  trips: number
  countries: { code: string; name: string }[]
  flights: number
  distanceKm: number
  earthLaps: number | null
  longestFlightKm: number | null
  daysAway: number
}

/** Longest display name a recap shows; longer input is cut, not rejected. */
export const MAX_DISPLAY_NAME = 40

/** What the owner's recap page loads: every year at once, so switching years is instant. */
export interface RecapOverview {
  /** Newest first. */
  years: number[]
  recaps: Record<number, YearRecap>
  shares: Record<number, { url: string; displayName: string | null }>
}

const EARTH_CIRCUMFERENCE_KM = 40_075
const CONNECTION_WINDOW_MS = 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const isoDate = (d: Date) => d.toISOString().slice(0, 10)
const yearOf = (date: string) => Number(date.slice(0, 4))

function countedTrips(trips: RecapTrip[], today: string): RecapTrip[] {
  return trips.filter(
    (t) => t.status !== "cancelled" && t.role !== "viewer" && t.startDate <= today,
  )
}

function overlapsYear(trip: RecapTrip, year: number): boolean {
  return trip.startDate <= `${year}-12-31` && trip.endDate > `${year}-01-01`
}

function flownFlights(flights: RecapFlight[], today: string): RecapFlight[] {
  return flights.filter(
    (f) => normalizeFlightStatus(f.status) !== "cancelled" && f.flightDate <= today,
  )
}

/** Nights spent away, as the dates of each night, inside the year and before today. */
function nights(trips: RecapTrip[], year: number, today: string): Set<string> {
  const result = new Set<string>()
  for (const trip of trips) {
    for (
      let t = Date.parse(`${trip.startDate}T00:00:00Z`);
      t < Date.parse(`${trip.endDate}T00:00:00Z`);
      t += DAY_MS
    ) {
      const night = isoDate(new Date(t))
      if (night >= today) break
      if (yearOf(night) === year) result.add(night)
    }
  }
  return result
}

function arrivalInstant(f: RecapFlight): number | null {
  return f.arrivalTime ? Date.parse(f.arrivalTime) : null
}

function departureInstant(f: RecapFlight): number | null {
  return f.departureTime ? Date.parse(f.departureTime) : null
}

/**
 * A connection: the next flight leaves the country this one landed in within
 * 24 hours. Without times, a same-or-next-day onward flight counts as one.
 */
function isConnection(arrival: RecapFlight, next: RecapFlight | undefined): boolean {
  if (!next || !arrival.arrivalCountry || next.departureCountry !== arrival.arrivalCountry) {
    return false
  }
  const landed = arrivalInstant(arrival)
  const leaves = departureInstant(next)
  if (landed != null && leaves != null) return leaves - landed < CONNECTION_WINDOW_MS
  const days =
    (Date.parse(`${next.flightDate}T00:00:00Z`) - Date.parse(`${arrival.flightDate}T00:00:00Z`)) /
    DAY_MS
  return days <= 1
}

function flightOrder(a: RecapFlight, b: RecapFlight): number {
  const byDate = a.flightDate.localeCompare(b.flightDate)
  if (byDate !== 0) return byDate
  return (departureInstant(a) ?? 0) - (departureInstant(b) ?? 0)
}

function flightCountries(flown: RecapFlight[], year: number, home: string | null): string[] {
  const ordered = flown.toSorted(flightOrder)
  const result: string[] = []
  ordered.forEach((f, i) => {
    if (yearOf(f.flightDate) !== year || !f.arrivalCountry) return
    if (f.arrivalCountry.toUpperCase() === home) return
    if (isConnection(f, ordered[i + 1])) return
    result.push(f.arrivalCountry)
  })
  return result
}

function flightDistanceKm(f: RecapFlight): number | null {
  const from = f.departureAirport ? airportCoordinates[f.departureAirport] : undefined
  const to = f.arrivalAirport ? airportCoordinates[f.arrivalAirport] : undefined
  return from && to ? haversineKm(from, to) : null
}

export function buildYearRecap(input: RecapInput, year: number, now: Date): YearRecap {
  const today = isoDate(now)
  const home = input.nationality?.toUpperCase() ?? null
  const trips = countedTrips(input.trips, today).filter((t) => overlapsYear(t, year))
  const flown = flownFlights(input.flights, today)
  const flownThisYear = flown.filter((f) => yearOf(f.flightDate) === year)

  const codes = new Set<string>()
  for (const t of trips) if (t.countryCode) codes.add(t.countryCode.toUpperCase())
  for (const code of flightCountries(flown, year, home)) codes.add(code.toUpperCase())
  for (const v of input.visitedCountries) {
    if (v.visitType === "visited" && v.visitedAt && yearOf(v.visitedAt) === year) {
      codes.add(v.countryCode.toUpperCase())
    }
  }

  const history = buildPassportHistory({
    flights: flownThisYear,
    visitedCountries: [],
    year,
    now,
  })
  const distances = flownThisYear.map(flightDistanceKm).filter((d): d is number => d != null)
  const laps = history.totalDistanceKm / EARTH_CIRCUMFERENCE_KM

  return {
    year,
    partial: today <= `${year}-12-31`,
    trips: trips.length,
    countries: [...codes]
      .map((code) => ({ code, name: countryByAlpha2.get(code)?.name ?? code }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    flights: history.totalFlights,
    distanceKm: history.totalDistanceKm,
    earthLaps: laps >= 0.5 ? Math.round(laps * 10) / 10 : null,
    longestFlightKm: distances.length > 0 ? Math.round(Math.max(...distances)) : null,
    daysAway: nights(trips, year, today).size,
  }
}

/** Years with at least one counted trip or flown flight, newest first. */
export function qualifyingYears(input: RecapInput, now: Date): number[] {
  const today = isoDate(now)
  const years = new Set<number>()
  for (const t of countedTrips(input.trips, today)) {
    for (let y = yearOf(t.startDate); y <= yearOf(t.endDate); y++) {
      if (overlapsYear(t, y) && y <= now.getUTCFullYear()) years.add(y)
    }
  }
  for (const f of flownFlights(input.flights, today)) years.add(yearOf(f.flightDate))
  return [...years].toSorted((a, b) => b - a)
}

export function recapHeadline(recap: YearRecap, displayName: string | null): string {
  const name = displayName?.trim().slice(0, MAX_DISPLAY_NAME)
  const subject = name ? `${name}'s ${recap.year}` : `My ${recap.year}`
  return `${subject} in travel${recap.partial ? " so far" : ""}`
}

/** The year the dashboard promotes a recap for: December looks at this year, January at last. */
export function recapSeasonYear(today: string): number | null {
  const match = /^(\d{4})-(\d{2})/.exec(today)
  if (!match) return null
  const year = Number(match[1])
  if (match[2] === "12") return year
  if (match[2] === "01") return year - 1
  return null
}
