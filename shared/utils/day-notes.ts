import { formatTime12h } from "./time-format"

export interface DayHoliday {
  name: string
  /** The date is worked out from the moon, so the real day can differ. */
  estimated: boolean
  scope: "national" | "regional"
  /** HH:MM, when only the later part of the day is a holiday. */
  startsAt?: string
  /** The country, or the region when only that region has the day off. */
  place: string
  /** The day's stops in that place. */
  activityIds: string[]
}

export interface DayPeriod {
  id: string
  name: string
  effect: string
  estimated: boolean
  /** First and last day, YYYY-MM-DD, both included. */
  from: string
  to: string
  place: string
}

/** Public holidays and busy or quiet times on one day of a trip. */
export interface TripDayNote {
  dayId: string
  dayNumber: number
  date: string
  holidays: DayHoliday[]
  periods: DayPeriod[]
  /** Countries we have no holiday data for: unknown, not "no holidays". */
  unknown: string[]
}

/** What decides a trip's notes. When this changes, the notes are out of date. */
export function dayNotesKey(trip: {
  countryCode?: string | null
  days: {
    id: string
    dayNumber: number
    date: string
    accommodationName: string | null
    accommodationLat: number | null
    accommodationLng: number | null
    accommodationAddress: string | null
    activities: { id: string; lat: number | null; lng: number | null; address: string | null }[]
  }[]
}): string {
  return JSON.stringify([
    trip.countryCode ?? null,
    trip.days
      .toSorted((a, b) => a.dayNumber - b.dayNumber)
      .map((d) => [
        d.id,
        d.date,
        d.accommodationName,
        d.accommodationLat,
        d.accommodationLng,
        d.accommodationAddress,
        d.activities
          .toSorted((a, b) => (a.id < b.id ? -1 : 1))
          .map((a) => [a.id, a.lat, a.lng, a.address]),
      ]),
  ])
}

/** Never says anything is closed: a holiday only means the hours may differ. */
export function holidayText(h: DayHoliday): string {
  const from = h.startsAt ? `from ${formatTime12h(h.startsAt)}` : ""
  return h.estimated
    ? `${h.name} is expected around this day in ${h.place}${from && `, ${from}`}`
    : `${h.name}, a public holiday in ${h.place}${from && ` ${from}`}`
}

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })

const periodDates = (p: DayPeriod) =>
  `${p.estimated ? "expected around " : ""}${shortDate(p.from)} to ${shortDate(p.to)}`

export function periodText(p: DayPeriod): string {
  return `${p.name} in ${p.place}, ${periodDates(p)}`
}

const listed = new Intl.ListFormat("en-GB", { type: "conjunction" })

/** Items that read the same apart from the place, each with all its places. */
function byPlaces<T extends { place: string }>(
  items: T[],
  same: (item: T) => string,
): { item: T; places: string }[] {
  return [...Map.groupBy(items, same).values()].map((group) => ({
    item: group[0]!,
    places: listed.format(new Set(group.map((i) => i.place))),
  }))
}

export interface DayNoteView {
  /** Always on screen. */
  first: string
  /** How many more holidays and periods are in `rest`. */
  more: number
  /** Behind a disclosure, when there is any. */
  rest: string[]
}

/** Each public holiday on a day in one line. */
export function holidayLines(note: TripDayNote): string[] {
  return byPlaces(note.holidays, (h) => [h.name, h.estimated, h.startsAt].join("|")).map(
    ({ item: h, places }) => {
      const from = h.startsAt ? ` from ${formatTime12h(h.startsAt)}` : ""
      const label = h.estimated ? `Expected around this day${from}` : `Public holiday${from}`
      return `${label}: ${h.name}, ${places}`
    },
  )
}

/** What the day view says about a day: one line, and the rest for whoever opens it. */
export function dayNoteView(note: TripDayNote): DayNoteView {
  const holidays = holidayLines(note)
  const periods = byPlaces(note.periods, (p) =>
    [p.name, p.effect, p.estimated, p.from, p.to].join("|"),
  ).map(({ item: p, places }) => ({
    label: `${p.name}, ${places}, ${periodDates(p)}`,
    effect: p.effect,
  }))
  const unknown = note.unknown.length
    ? [`We don't have public holiday dates for ${listed.format(note.unknown)}.`]
    : []

  const [first = "", ...others] = [...holidays, ...periods.map((p) => p.label), ...unknown]
  const hours = holidays.length > 0 ? ["Check opening hours before you go."] : []
  if (holidays.length === 1 && others.length === 0) {
    return { first: `${first}. ${hours[0]}`, more: 0, rest: [] }
  }
  // Two periods with the same advice share it, and the line on screen isn't said again.
  const advice = [...Map.groupBy(periods, (p) => p.effect)].map(([effect, group]) =>
    [...group.map((p) => p.label).filter((label) => label !== first), effect]
      .join(". ")
      .replace(/\.$/, "")
      .concat("."),
  )
  return {
    first,
    more: others.length,
    rest: [...holidays.slice(1), ...hours, ...advice, ...unknown.filter((line) => line !== first)],
  }
}
