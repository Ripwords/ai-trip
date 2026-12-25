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
