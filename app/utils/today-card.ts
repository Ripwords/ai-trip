import { sceneForCountry, type SceneKind } from "./travel-scene"

interface TodayStop {
  name: string
  suggestedTime: string | null
  address?: string | null
  sortOrder: number
}

export interface TodayTrip {
  id: string
  destination: string
  countryCode?: string | null
  startDate: string | null
  endDate: string | null
  status?: string | null
  days?: { id: string; dayNumber: number; date: string | null; activities?: TodayStop[] }[]
}

export interface TodayCard {
  tripId: string
  dayId: string
  title: string
  dayNumber: number
  dayCount: number
  next: { name: string; time: string | null; address: string | null } | null
  note: "none-planned" | "all-done" | null
  /** Trips under way today that this card isn't about. */
  alsoNow: string[]
  scene: SceneKind
}

function minutesOf(time: string | null): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time?.trim() ?? "")
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/**
 * The soonest stop still to come. When every time has passed, a stop without a
 * time counts only if it was put after the last timed one: earlier ones have
 * most likely been done.
 */
function nextStop(stops: TodayStop[], nowMinutes: number): TodayStop | null {
  const ordered = stops
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .map((stop) => ({ stop, minutes: minutesOf(stop.suggestedTime) }))
  const upcoming = ordered
    .filter((s) => s.minutes !== null && s.minutes >= nowMinutes)
    .toSorted((a, b) => a.minutes! - b.minutes!)[0]
  if (upcoming) return upcoming.stop

  const lastTimed = ordered.findLastIndex((s) => s.minutes !== null)
  return ordered[lastTimed + 1]?.stop ?? null
}

export function todayCard(trips: TodayTrip[], today: string, nowMinutes: number): TodayCard | null {
  const underWay = trips
    .filter(
      (trip) =>
        trip.status !== "cancelled" &&
        trip.startDate &&
        trip.endDate &&
        trip.startDate <= today &&
        today <= trip.endDate,
    )
    .toSorted((a, b) => b.startDate!.localeCompare(a.startDate!))

  for (const trip of underWay) {
    const day = trip.days?.find((d) => d.date === today)
    if (!day) continue

    const stops = day.activities ?? []
    const next = nextStop(stops, nowMinutes)
    return {
      tripId: trip.id,
      dayId: day.id,
      title: trip.destination.split(",")[0]!.trim(),
      dayNumber: day.dayNumber,
      dayCount: trip.days!.length,
      next: next && {
        name: next.name,
        time: minutesOf(next.suggestedTime) === null ? null : next.suggestedTime,
        address: next.address ?? null,
      },
      note: next ? null : stops.length ? "all-done" : "none-planned",
      alsoNow: underWay.filter((t) => t.id !== trip.id).map((t) => t.id),
      scene: sceneForCountry(trip.countryCode),
    }
  }
  return null
}
