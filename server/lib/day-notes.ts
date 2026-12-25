import { countryByAlpha2 } from "#shared/utils/countries"
import type { TripDayNote } from "#shared/utils/day-notes"
import { haversineKm, type LatLng } from "../utils/geo"
import { escapeCtx } from "../utils/sanitize"
import { addressArea, type AddressArea } from "./address-area"
import { reverseGeocode, type CountryRegion } from "./google-maps"
import { matchRegion, plainRegionName, publicHolidaysOn } from "./holidays"
import { peakPeriodsOn } from "./peak-periods"

/**
 * Public holidays and busy periods for each day of a trip, by where the traveler
 * is that day. One day can be in two countries, so this works on places, not days.
 */

export interface NotesActivity {
  id: string
  lat: number | null
  lng: number | null
  address: string | null
}

export interface NotesDay {
  id: string
  dayNumber: number
  date: string
  accommodationName: string | null
  accommodationLat: number | null
  accommodationLng: number | null
  accommodationAddress: string | null
  activities: NotesActivity[]
}

export interface NotesTrip {
  countryCode: string | null
  days: NotesDay[]
}

/** `area` is what the address already says, so an answer is never shared across a border. */
export type RegionLookup = (
  lat: number,
  lng: number,
  area?: string,
) => Promise<CountryRegion | null>

/** Points this close together share one lookup when their addresses name the same area. */
const SAME_PLACE_KM = 10
/** Without an address to go by, a border can run between two points this far apart. */
const UNKNOWN_AREA_KM = 1
/** Each lookup is paid for, so an endless road trip must not run up a bill. */
export const MAX_PLACE_LOOKUPS = 12

interface Point extends LatLng {
  area: AddressArea | null
}

function point(lat: number | null, lng: number | null, address: string | null): Point | null {
  return lat != null && lng != null ? { lat, lng, area: addressArea(address) } : null
}

const stayPoint = (d: NotesDay) =>
  point(d.accommodationLat, d.accommodationLng, d.accommodationAddress)

const areaKey = (area: AddressArea) => [area.countryCode, area.regionCode].filter(Boolean).join("-")

/** How far apart two points may be and still be in one place. */
function sharedKm(a: Point, b: Point): number {
  if (!a.area || !b.area) return UNKNOWN_AREA_KM
  if (a.area.countryCode !== b.area.countryCode) return -1
  const { regionCode } = a.area
  const other = b.area.regionCode
  return regionCode && other && regionCode !== other ? -1 : SAME_PLACE_KM
}

function nearest(centres: Point[], p: Point): Point | null {
  let best: Point | null = null
  let bestKm = Infinity
  for (const c of centres) {
    const km = haversineKm(c, p)
    if (km <= sharedKm(c, p) && km < bestKm) {
      best = c
      bestKm = km
    }
  }
  return best
}

/**
 * One point per place the trip visits, taken from each day in turn so that no day
 * uses up the lookups. Within a day the stay is first, then the stops by id and not
 * by their order, so moving stops around asks Google nothing new.
 */
function placeCentres(days: NotesDay[]): Point[] {
  const queues = days
    .toSorted((a, b) => a.dayNumber - b.dayNumber)
    .map((d) =>
      [
        stayPoint(d),
        ...d.activities
          .toSorted((a, b) => (a.id < b.id ? -1 : 1))
          .map((a) => point(a.lat, a.lng, a.address)),
      ].filter((p) => p !== null),
    )
  const centres: Point[] = []
  while (queues.some((q) => q.length > 0)) {
    for (const queue of queues) {
      let next = queue.shift()
      while (next && nearest(centres, next)) next = queue.shift()
      if (!next) continue
      centres.push(next)
      if (centres.length === MAX_PLACE_LOOKUPS) return centres
    }
  }
  return centres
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
    regionName: found.region && plainRegionName(found.region.long),
  }
}

function wholeCountry(countryCode: string | null): Place | null {
  const country = countryCode ? countryByAlpha2.get(countryCode) : undefined
  return country
    ? {
        countryCode: country.alpha2,
        countryName: country.name,
        regionCode: null,
        regionName: null,
      }
    : null
}

/** The last stay named on or before this day. One that isn't on the map still ends the one before it. */
function stayOn(day: NotesDay, allDays: NotesDay[]): NotesDay | undefined {
  return allDays
    .filter((d) => d.dayNumber <= day.dayNumber && (d.accommodationName || stayPoint(d)))
    .toSorted((a, b) => b.dayNumber - a.dayNumber)[0]
}

interface DayPlace {
  place: Place
  activityIds: string[]
}

/** The places a day touches, each with the stops in it. */
function placesOnDay(
  day: NotesDay,
  allDays: NotesDay[],
  home: Place | null,
  locate: (p: Point) => Place | null,
): DayPlace[] {
  const places = new Map<string, DayPlace>()
  let onMap = 0
  let unknown = 0
  const add = (place: Place | null, activityId?: string) => {
    if (!place) {
      unknown++
      return
    }
    const key = `${place.countryCode}:${place.regionCode ?? ""}`
    const entry = places.get(key) ?? { place, activityIds: [] }
    if (activityId) entry.activityIds.push(activityId)
    places.set(key, entry)
  }

  const stay = stayOn(day, allDays)
  const stayAt = stay && stayPoint(stay)
  if (stayAt) {
    onMap++
    add(locate(stayAt))
  }
  const offMap: string[] = []
  for (const a of day.activities) {
    const p = point(a.lat, a.lng, a.address)
    if (p) {
      onMap++
      add(locate(p), a.id)
    } else offMap.push(a.id)
  }
  if (onMap === 0) {
    const area = addressArea(stay?.accommodationAddress)
    if (home && (!area || area.countryCode === home.countryCode)) add(home)
  }
  // A stop that isn't on the map can only be in the day's place when there is just one.
  if (places.size === 1 && unknown === 0) [...places.values()][0]!.activityIds.push(...offMap)
  return [...places.values()]
}

const TOO_SLOW = Symbol("too slow")

function within<T>(work: Promise<T>, ms: number | undefined): Promise<T | typeof TOO_SLOW> {
  if (ms === undefined) return work
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<typeof TOO_SLOW>((resolve) => {
    timer = setTimeout(() => resolve(TOO_SLOW), ms)
  })
  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

/** Only days with something to say are returned. */
export async function buildDayNotes(
  trip: NotesTrip,
  lookup: RegionLookup,
  maxWaitMs?: number,
): Promise<TripDayNote[]> {
  const centres = placeCentres(trip.days)
  const found = new Map<Point, Place>()
  const late = new Set<Point>()
  await Promise.all(
    centres.map(async (c) => {
      try {
        const answer = await within(
          lookup(c.lat, c.lng, c.area ? areaKey(c.area) : undefined),
          maxWaitMs,
        )
        if (answer === TOO_SLOW) late.add(c)
        else if (answer) found.set(c, toPlace(answer))
      } catch (e: unknown) {
        console.error("[day-notes] Place lookup failed, using the trip's country:", e)
      }
    }),
  )

  const home = wholeCountry(trip.countryCode)
  // Older trips have no country saved. One that every place is in will do for a day without any.
  const visited = new Set([...found.values()].map((p) => p.countryCode))
  const emptyDayHome =
    home ??
    (visited.size === 1 && found.size === centres.length ? wholeCountry([...visited][0]!) : null)
  const locate = (p: Point): Place | null => {
    const centre = nearest(centres, p)
    const place = centre && found.get(centre)
    if (place) return place
    // The trip's country is only a fair guess when nothing speaks against it.
    if (p.area) return p.area.countryCode === home?.countryCode ? home : null
    return centre && !late.has(centre) ? home : null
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
    for (const { place, activityIds } of placesOnDay(day, trip.days, emptyDayHome, locate)) {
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

/**
 * Day notes for the app. A problem here only ever means fewer notes. With
 * `maxWaitMs`, a place that takes longer than that has no notes this time.
 */
export async function loadDayNotes(
  trip: NotesTrip,
  options: { lookup?: RegionLookup; maxWaitMs?: number } = {},
): Promise<TripDayNote[]> {
  try {
    return await buildDayNotes(trip, options.lookup ?? reverseGeocode, options.maxWaitMs)
  } catch (e: unknown) {
    console.error("[day-notes] Unavailable, proceeding without:", e)
    return []
  }
}

// ── For the AI ───────────────────────────────────────────────────────

/**
 * One day's notes as plain facts for a prompt. `said` holds the advice that an
 * earlier day already gave, by the number of that day.
 */
export function dayNoteText(note: TripDayNote, said: Map<string, number> = new Map()): string {
  const holidays = note.holidays.map((h) => {
    const name = escapeCtx(h.name)
    const place = escapeCtx(h.place)
    const from = h.startsAt ? ` from ${h.startsAt}` : ""
    return h.estimated
      ? `Public holiday: ${name} is expected around this day in ${place}${from} (the date is an estimate).`
      : `Public holiday: ${name} in ${place}${from}.`
  })
  const periods = note.periods.map((p) => {
    const what = `Busy or quiet period: ${escapeCtx(p.name)} in ${escapeCtx(p.place)}`
    const key = [p.name, p.place, p.from].join("|")
    const day = said.get(key)
    if (day !== undefined) return `${what} (see Day ${day}).`
    said.set(key, note.dayNumber)
    const dates = `${p.estimated ? "expected around " : ""}${p.from} to ${p.to}`
    const adviceFrom = said.get(p.effect)
    if (adviceFrom !== undefined) return `${what}, ${dates}. Same advice as on Day ${adviceFrom}.`
    said.set(p.effect, note.dayNumber)
    return `${what}, ${dates}. ${p.effect}`
  })
  const unknown = note.unknown.map(
    (c) =>
      `Public holidays in ${escapeCtx(c)} are not known to us. That does not mean there are none.`,
  )
  return [...holidays, ...periods, ...unknown].join(" ")
}

/** Every day's notes for one prompt, by day id. A long period explains itself once. */
export function dayNoteTexts(notes: TripDayNote[]): Map<string, string> {
  const said = new Map<string, number>()
  return new Map(
    notes.toSorted((a, b) => a.dayNumber - b.dayNumber).map((n) => [n.dayId, dayNoteText(n, said)]),
  )
}

export const HOLIDAY_GUIDANCE =
  "On a public holiday or in a busy period, places may be closed or run shorter hours, and transport and hotels may be busy. Prefer places likely to be open. Never say that a place is closed because of a holiday: say to check its opening hours."

/** For a prompt that plans a single day. */
export function buildDayNoteCtx(note?: TripDayNote | null): string {
  return note ? `\nHOLIDAYS AND SEASON ON THIS DAY: ${dayNoteText(note)} ${HOLIDAY_GUIDANCE}` : ""
}
