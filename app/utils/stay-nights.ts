import { dayLabel } from "./day-facts"

export interface StayFields {
  accommodationName: string | null
  accommodationPlaceId: string | null
  accommodationAddress: string | null
  accommodationLat: number | null
  accommodationLng: number | null
}

export interface StayDay extends StayFields {
  id: string
  dayNumber: number
  date: string
}

const inOrder = <T extends { dayNumber: number }>(days: readonly T[]) =>
  days.toSorted((a, b) => a.dayNumber - b.dayNumber)

/** The nights a new stay covers by default. Nobody sleeps on the departure day. */
export function freeNights(days: readonly StayDay[], dayId: string): string[] {
  const sorted = inOrder(days)
  const start = sorted.findIndex((d) => d.id === dayId)
  if (start < 0) return []
  const current = sorted[start]!.accommodationName
  const nights = [dayId]
  for (const day of sorted.slice(start + 1, -1)) {
    if (day.accommodationName && day.accommodationName !== current) break
    nights.push(day.id)
  }
  return nights
}

/** The unbroken nights at this day's hotel, on both sides of it. */
export function stayRun(days: readonly StayDay[], dayId: string): string[] {
  const sorted = inOrder(days)
  let first = sorted.findIndex((d) => d.id === dayId)
  const name = sorted[first]?.accommodationName
  if (!name) return []
  let last = first
  while (sorted[first - 1]?.accommodationName === name) first--
  while (sorted[last + 1]?.accommodationName === name) last++
  return sorted.slice(first, last + 1).map((d) => d.id)
}

export function replacedStays(
  days: readonly StayDay[],
  dayIds: readonly string[],
  name: string,
): string[] {
  const others = inOrder(days)
    .filter((d) => dayIds.includes(d.id))
    .map((d) => d.accommodationName)
    .filter((n): n is string => !!n && n !== name)
  return [...new Set(others)]
}

/** What each night holds now, grouped so putting it back takes one request per hotel. */
export function stayGroups(
  days: readonly StayDay[],
  dayIds: readonly string[],
): (StayFields & { dayIds: string[] })[] {
  const groups = new Map<string, StayFields & { dayIds: string[] }>()
  for (const day of inOrder(days)) {
    if (!dayIds.includes(day.id)) continue
    const key = JSON.stringify([day.accommodationName, day.accommodationPlaceId])
    const group = groups.get(key)
    if (group) {
      group.dayIds.push(day.id)
      continue
    }
    groups.set(key, {
      dayIds: [day.id],
      accommodationName: day.accommodationName,
      accommodationPlaceId: day.accommodationPlaceId,
      accommodationAddress: day.accommodationAddress,
      accommodationLat: day.accommodationLat,
      accommodationLng: day.accommodationLng,
    })
  }
  return [...groups.values()]
}

export function nightsLabel(days: readonly StayDay[], dayIds: readonly string[]): string {
  const dates = inOrder(days)
    .filter((d) => dayIds.includes(d.id))
    .map((d) => dayLabel(d.date))
  if (dates.length < 2) return `Night of ${dates[0] ?? ""}`
  return `Nights of ${dates[0]} to ${dates.at(-1)}`
}
