import type { ReviewFinding } from "~/types/review"
import { dayList } from "./day-list"

interface SignedDay {
  id: string
  activities: {
    id: string
    placeId?: string | null
    suggestedTime?: string | null
    estimatedDurationMinutes?: number | null
  }[]
}

const RANK = { critical: 0, warning: 1, suggestion: 2 } as const

const worstFirst = (findings: ReviewFinding[]) =>
  findings.toSorted((a, b) => RANK[a.severity] - RANK[b.severity])

/** About the step from one stop to a later one, so it is said once, on the later stop. */
const BETWEEN_STOPS = new Set([
  "activity-overlap",
  "insufficient-transfer-time",
  "activities-out-of-order",
  "long-travel-segment",
  "duplicate-place",
])

/** Said elsewhere: the stop's own "Add time" button and edit form, or the note at the top of the day. */
const ASKED_ELSEWHERE = new Set([
  "missing-activity-time",
  "missing-activity-duration",
  "public-holiday",
])

export function findingKey(finding: Pick<ReviewFinding, "code" | "dayId">, stopId: string): string {
  return `${finding.dayId}:${finding.code}:${stopId}`
}

function isAbout(finding: ReviewFinding, stopId: string): boolean {
  const ids = finding.activityIds ?? []
  return BETWEEN_STOPS.has(finding.code) ? ids.at(-1) === stopId : ids.includes(stopId)
}

/** The one problem worth a line under this stop. */
export function findingForStop(
  findings: ReviewFinding[],
  stopId: string,
  hidden: ReadonlySet<string>,
): ReviewFinding | null {
  const shown = findings.filter(
    (f) =>
      f.severity !== "suggestion" &&
      !ASKED_ELSEWHERE.has(f.code) &&
      isAbout(f, stopId) &&
      !hidden.has(findingKey(f, stopId)),
  )
  return worstFirst(shown)[0] ?? null
}

/** What has to stay the same for a hidden problem to stay hidden. */
export function daySignature(day: SignedDay): string {
  return JSON.stringify(
    day.activities.map((a) => [a.id, a.placeId, a.suggestedTime, a.estimatedDurationMinutes]),
  )
}

export function stillHidden(stored: Record<string, string>, days: SignedDay[]): Set<string> {
  const signatures = new Map(days.map((d) => [d.id, daySignature(d)]))
  return new Set(
    Object.keys(stored).filter((key) => signatures.get(key.split(":")[0]!) === stored[key]),
  )
}

const TRIP_WIDE = [
  {
    code: "missing-start-point",
    title: "No place to start from",
    text: "Add where you're staying so travel times start from the right place.",
  },
  {
    code: "missing-accommodation-coordinates",
    title: "Your stay isn't on the map",
    text: "Pick your stay from the search results so travel times can be worked out.",
  },
]

export interface TripFinding {
  title: string
  text: string
  days: string
  /** The earliest day's, for its button. */
  finding: ReviewFinding
}

export interface DayFindings {
  dayId: string
  dayNumber: number
  findings: ReviewFinding[]
}

export function groupFindings(findings: ReviewFinding[]): {
  trip: TripFinding[]
  days: DayFindings[]
} {
  const ordered = findings.toSorted((a, b) => a.dayNumber - b.dayNumber)
  const trip = TRIP_WIDE.flatMap(({ code, title, text }) => {
    const same = ordered.filter((f) => f.code === code)
    const first = same[0]
    return first
      ? [{ title, text, days: dayList(same.map((f) => f.dayNumber)), finding: first }]
      : []
  })

  const days = new Map<string, DayFindings>()
  for (const f of ordered) {
    if (TRIP_WIDE.some((t) => t.code === f.code)) continue
    const day = days.get(f.dayId) ?? { dayId: f.dayId, dayNumber: f.dayNumber, findings: [] }
    days.set(f.dayId, { ...day, findings: worstFirst([...day.findings, f]) })
  }
  return { trip, days: [...days.values()] }
}

export function fixRequest(finding: ReviewFinding): string {
  return `${finding.message} How could we fix this on Day ${finding.dayNumber}?`
}

const STOP_LINES: Record<string, string> = {
  "activity-before-flight-arrival": "Starts before your flight lands",
  "activity-soon-after-flight-arrival": "Tight after your flight lands",
  "activity-close-to-flight-departure": "Tight before your flight leaves",
  "activity-after-flight-departure": "Too late to make your flight",
  "missing-activity-coordinates": "Not on the map",
  "activities-out-of-order": "Out of time order",
  "activity-overlap": "Starts before the stop above has finished",
  "insufficient-transfer-time": "Not enough time to get here",
  "long-travel-segment": "Far from the stop above",
  "duplicate-place": "Already on your plan",
  "evening-activity-far-from-stay": "Far from tonight's stay",
  "late-ending": "Ends late",
}

/** The finding in a few words, as seen from the stop it sits under. */
export function stopLine(finding: ReviewFinding, date: string): string {
  if (finding.code === "venue-closed-on-day") {
    const weekday = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    })
    return `Closed on ${weekday}s`
  }
  return STOP_LINES[finding.code] ?? finding.title
}

/** Whether the check already covers the day's own "starts too early" notice. */
export function saysOverlap(findings: ReviewFinding[], stopId: string): boolean {
  return findings.some(
    (f) =>
      (f.code === "activity-overlap" || f.code === "insufficient-transfer-time") &&
      isAbout(f, stopId),
  )
}
