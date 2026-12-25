export interface DayHoliday {
  name: string
  /** The date is worked out from the moon, so the real day can differ. */
  estimated: boolean
  scope: "national" | "regional"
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

/** Never says anything is closed: a holiday only means the hours may differ. */
export function holidayText(h: DayHoliday): string {
  return h.estimated
    ? `${h.name} is expected around this day in ${h.place}`
    : `${h.name}, a public holiday in ${h.place}`
}

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })

export function periodText(p: DayPeriod): string {
  return `${p.name} in ${p.place}, ${p.estimated ? "about " : ""}${shortDate(p.from)} to ${shortDate(p.to)}`
}

/** What the day view says about a day, one line per thing. */
export function dayNoteLines(note: TripDayNote): string[] {
  return [
    ...note.holidays.map((h, i) => {
      const last = i === note.holidays.length - 1
      return `${holidayText(h)}.${last ? " Check opening hours before you go." : ""}`
    }),
    ...note.periods.map((p) => `${periodText(p)}. ${p.effect}`),
    ...(note.unknown.length
      ? [`We don't have public holiday dates for ${note.unknown.join(" and ")}.`]
      : []),
  ]
}
