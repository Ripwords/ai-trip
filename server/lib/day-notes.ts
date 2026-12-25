import { countryByAlpha2 } from "#shared/utils/countries"
import type { TripDayNote } from "#shared/utils/day-notes"
import { haversineKm, type LatLng } from "../utils/geo"
import { escapeCtx } from "../utils/sanitize"
import { reverseGeocode, type CountryRegion } from "./google-maps"
import { matchRegion, publicHolidaysOn } from "./holidays"
import { effectiveAccommodation } from "./itinerary-review"
import { peakPeriodsOn } from "./peak-periods"

/**
 * Public holidays and busy periods for each day of a trip, by where the traveler
 * is that day. One day can be in two countries, so this works on places, not days.
 */

export interface NotesActivity {
  id: string
  lat: number | null
  lng: number | null
}

export interface NotesDay {
  id: string
  dayNumber: number
  date: string
  accommodationName: string | null
  accommodationLat: number | null
  accommodationLng: number | null
  activities: NotesActivity[]
}

export interface NotesTrip {
  countryCode: string | null
  days: NotesDay[]
}

export type RegionLookup = (lat: number, lng: number) => Promise<CountryRegion | null>

/** Points this close together share one lookup. */
const SAME_PLACE_KM = 10
/** Each lookup is paid for, so an endless road trip must not run up a bill. */
export const MAX_PLACE_LOOKUPS = 12

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)

function point(lat: number | null, lng: number | null): LatLng | null {
  return lat != null && lng != null ? { lat, lng } : null
}

function nearest(centres: LatLng[], p: LatLng): LatLng | null {
  let best: LatLng | null = null
  let bestKm = SAME_PLACE_KM
  for (const c of centres) {
    const km = haversineKm(c, p)
    if (km <= bestKm) {
      best = c
      bestKm = km
    }
  }
  return best
}

/**
 * One point per place the trip visits. Stays first, then stops by id and not by
 * their order in the day, so moving stops around asks Google nothing new.
 */
function placeCentres(days: NotesDay[]): LatLng[] {
  const stays = days.map((d) => point(d.accommodationLat, d.accommodationLng))
  const stops = days
    .flatMap((d) => d.activities)
    .toSorted(byId)
    .map((a) => point(a.lat, a.lng))
  const centres: LatLng[] = []
  for (const p of [...stays, ...stops]) {
    if (p && !nearest(centres, p)) centres.push(p)
  }
  return centres.slice(0, MAX_PLACE_LOOKUPS)
}

interface Place {
  countryCode: string
  countryName: string
  regionCode: string | null
  regionName: string | null
}

function toPlace(found: CountryRegion): Place {
  return {
    countryCode: found.countryCode,
    countryName: countryByAlpha2.get(found.countryCode)?.name ?? found.countryName,
    regionCode: matchRegion(found.countryCode, found.region),
    regionName: found.region?.long ?? null,
  }
}

/** The places a day touches, each with the stops in it. */
function placesOnDay(
  day: NotesDay,
  allDays: NotesDay[],
  locate: (p: LatLng | null) => Place | null,
): { place: Place; activityIds: string[] }[] {
  const places = new Map<string, { place: Place; activityIds: string[] }>()
  const add = (place: Place | null, activityId?: string) => {
    if (!place) return
    const key = `${place.countryCode}:${place.regionCode ?? ""}`
    const entry = places.get(key) ?? { place, activityIds: [] }
    if (activityId) entry.activityIds.push(activityId)
    places.set(key, entry)
  }

  const stay = effectiveAccommodation(day, allDays)
  if (stay) add(locate(stay))
  const unplaced: string[] = []
  for (const a of day.activities) {
    const p = point(a.lat, a.lng)
    if (p) add(locate(p), a.id)
    else unplaced.push(a.id)
  }
  if (places.size === 0) add(locate(null))
  // A stop that isn't on the map can only be in the day's place when there is just one.
  if (places.size === 1) [...places.values()][0]!.activityIds.push(...unplaced)
  return [...places.values()]
}

/** Only days with something to say are returned. */
export async function buildDayNotes(trip: NotesTrip, lookup: RegionLookup): Promise<TripDayNote[]> {
  const centres = placeCentres(trip.days)
  const found = new Map<LatLng, Place>()
  await Promise.all(
    centres.map(async (c) => {
      try {
        const answer = await lookup(c.lat, c.lng)
        if (answer) found.set(c, toPlace(answer))
      } catch (e: unknown) {
        console.error("[day-notes] Place lookup failed, using the trip's country:", e)
      }
    }),
  )

  const country = trip.countryCode ? countryByAlpha2.get(trip.countryCode) : undefined
  const home: Place | null = country
    ? {
        countryCode: country.alpha2,
        countryName: country.name,
        regionCode: null,
        regionName: null,
      }
    : null
  const locate = (p: LatLng | null): Place | null => {
    const centre = p && nearest(centres, p)
    return (centre && found.get(centre)) || home
  }

  return trip.days.flatMap((day): TripDayNote[] => {
    const note: TripDayNote = {
      dayId: day.id,
      dayNumber: day.dayNumber,
      date: day.date,
      holidays: [],
      periods: [],
      unknown: [],
    }
    for (const { place, activityIds } of placesOnDay(day, trip.days, locate)) {
      const { supported, holidays } = publicHolidaysOn(
        place.countryCode,
        place.regionCode,
        day.date,
      )
      if (!supported && !note.unknown.includes(place.countryName)) {
        note.unknown.push(place.countryName)
      }
      for (const h of holidays) {
        const name = h.scope === "regional" ? place.regionName : null
        const where = name ?? place.countryName
        const same = note.holidays.find((o) => o.name === h.name && o.place === where)
        if (same) same.activityIds.push(...activityIds)
        else note.holidays.push({ ...h, place: where, activityIds: [...activityIds] })
      }
      for (const p of peakPeriodsOn(place.countryCode, day.date)) {
        const listed = note.periods.some((o) => o.id === p.id && o.place === place.countryName)
        if (!listed) note.periods.push({ ...p, place: place.countryName })
      }
    }
    return note.holidays.length + note.periods.length + note.unknown.length > 0 ? [note] : []
  })
}

/** Day notes for the app. A problem here only ever means fewer notes. */
export async function loadDayNotes(
  trip: NotesTrip,
  lookup: RegionLookup = reverseGeocode,
): Promise<TripDayNote[]> {
  try {
    return await buildDayNotes(trip, lookup)
  } catch (e: unknown) {
    console.error("[day-notes] Unavailable, proceeding without:", e)
    return []
  }
}

// ── For the AI ───────────────────────────────────────────────────────

/** One day's notes as plain facts for a prompt. */
export function dayNoteText(note: TripDayNote): string {
  const holidays = note.holidays.map((h) => {
    const name = escapeCtx(h.name)
    const place = escapeCtx(h.place)
    return h.estimated
      ? `Public holiday: ${name} is expected around this day in ${place} (the date is an estimate).`
      : `Public holiday: ${name} in ${place}.`
  })
  const periods = note.periods.map(
    (p) =>
      `Busy or quiet period: ${escapeCtx(p.name)} in ${escapeCtx(p.place)}, ${p.estimated ? "about " : ""}${p.from} to ${p.to}. ${p.effect}`,
  )
  const unknown = note.unknown.map(
    (c) =>
      `Public holidays in ${escapeCtx(c)} are not known to us. That does not mean there are none.`,
  )
  return [...holidays, ...periods, ...unknown].join(" ")
}

export const HOLIDAY_GUIDANCE =
  "On a public holiday or in a busy period, places may be closed or run shorter hours, and transport and hotels may be busy. Prefer places likely to be open. Never say that a place is closed because of a holiday: say to check its opening hours."

/** For a prompt that plans a single day. */
export function buildDayNoteCtx(note?: TripDayNote | null): string {
  return note ? `\nHOLIDAYS AND SEASON ON THIS DAY: ${dayNoteText(note)} ${HOLIDAY_GUIDANCE}` : ""
}
