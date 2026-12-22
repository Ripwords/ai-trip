interface OpenableDay {
  id: string
  dayNumber: number
  date: string
  activities: unknown[]
}

/** The day a shared trip opens on: today while it runs, otherwise the first with something on it. */
export function openingDay(days: OpenableDay[], today: string): string | null {
  const ordered = days.toSorted((a, b) => a.dayNumber - b.dayNumber)
  const day =
    ordered.find((d) => d.date === today) ??
    ordered.find((d) => d.activities.length > 0) ??
    ordered[0]
  return day?.id ?? null
}
