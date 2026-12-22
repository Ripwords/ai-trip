import { parseOpeningWindow } from "../utils/schedule"
import type { DayRef } from "./proposal-targeting"

/** The days a place is shut, going by its regular weekly hours. */
export function closedDays(
  days: DayRef[],
  openingHours: string[] | null | undefined,
): { dayNumber: number; weekday: string }[] {
  return days.flatMap(({ dayNumber, date }) =>
    date && parseOpeningWindow(openingHours, date) === "closed"
      ? [
          {
            dayNumber,
            weekday: new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { weekday: "long" }),
          },
        ]
      : [],
  )
}
