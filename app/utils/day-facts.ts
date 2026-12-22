import { formatTime12h } from "../composables/useTimeFormat"

interface TimedStop {
  id: string
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
}
interface TravelLeg {
  fromActivityId: string
  durationSeconds?: number | null
}

const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  )

export const weekdayLabel = (date: string) => part(date, { weekday: "short" })
export const dayOfMonth = (date: string) => part(date, { day: "numeric" })
export const monthLabel = (date: string) => part(date, { month: "short" })

/** "Mon 11 Jan" */
export const dayLabel = (date: string) =>
  `${weekdayLabel(date)} ${dayOfMonth(date)} ${monthLabel(date)}`

function startMinutes(stop: TimedStop): number | null {
  const match = stop.suggestedTime?.match(/^(\d{1,2}):(\d{2})/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function clock(minutes: number): string {
  const inDay = minutes % (24 * 60)
  return formatTime12h(`${Math.floor(inDay / 60)}:${String(inDay % 60).padStart(2, "0")}`)
}

/** True when a stop starts before the one listed above it has ended and been left. */
export function overlapsPrevious(
  stops: readonly TimedStop[],
  index: number,
  travel: readonly TravelLeg[] = [],
): boolean {
  const previous = stops[index - 1]
  const current = stops[index]
  if (!previous || !current) return false
  const previousStart = startMinutes(previous)
  const start = startMinutes(current)
  if (previousStart === null || start === null) return false
  const seconds = travel.find((t) => t.fromActivityId === previous.id)?.durationSeconds ?? 0
  return start < previousStart + (previous.estimatedDurationMinutes ?? 0) + Math.ceil(seconds / 60)
}

/** What is known about a day at a glance. An unknown end time is left out, never guessed. */
export function daySummary(
  stops: readonly TimedStop[],
  travel: readonly TravelLeg[] = [],
): { text: string; overlaps: number } {
  if (stops.length === 0) return { text: "Nothing planned", overlaps: 0 }

  const timed = stops.flatMap((stop) => {
    const start = startMinutes(stop)
    return start === null ? [] : [{ start, duration: stop.estimatedDurationMinutes }]
  })
  const parts = [stopCount(stops.length)]
  if (timed.length === 0) {
    parts.push("no times yet")
  } else {
    const first = Math.min(...timed.map((t) => t.start))
    const lastStart = Math.max(...timed.map((t) => t.start))
    const endKnown = timed.every((t) => t.duration !== null || t.start < lastStart)
    const end = Math.max(...timed.map((t) => t.start + (t.duration ?? 0)))
    parts.push(endKnown ? `${clock(first)} to ${clock(end)}` : `from ${clock(first)}`)
    const untimed = stops.length - timed.length
    if (untimed > 0) parts.push(`${untimed} without a time`)
  }
  return {
    text: parts.join(", "),
    overlaps: stops.filter((_, i) => overlapsPrevious(stops, i, travel)).length,
  }
}

const stopCount = (n: number) => `${n} ${n === 1 ? "stop" : "stops"}`

/** One entry per day for the day strip. `month` is set only where a new month starts. */
export function stripDays(
  days: readonly { id: string; date: string; activities: readonly unknown[] }[],
  today: string,
  draftDayIds: ReadonlySet<string> = new Set(),
) {
  return days.map((day, i) => {
    const month = monthLabel(day.date)
    const previous = days[i - 1]
    const isToday = day.date === today
    const stops = day.activities.length
    const hasDraft = draftDayIds.has(day.id)
    const planned = stops ? stopCount(stops) : !hasDraft && "nothing planned"
    return {
      id: day.id,
      weekday: weekdayLabel(day.date),
      number: dayOfMonth(day.date),
      month: previous && monthLabel(previous.date) === month ? null : month,
      hasStops: stops > 0,
      hasDraft,
      isToday,
      label: [dayLabel(day.date), isToday && "today", planned, hasDraft && "draft waiting"]
        .filter(Boolean)
        .join(", "),
    }
  })
}
