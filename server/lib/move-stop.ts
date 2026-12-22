interface Stop {
  id: string
  suggestedTime: string | null
}

function minutesOf(time: string | null): number | null {
  const match = time?.match(/^(\d{1,2}):(\d{2})/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** Before the first stop that starts later; last when there is no time to go by. */
export function positionByTime(
  stops: readonly { suggestedTime: string | null }[],
  time: string | null,
): number {
  const start = minutesOf(time)
  if (start === null) return stops.length
  const later = stops.findIndex((s) => (minutesOf(s.suggestedTime) ?? -1) > start)
  return later === -1 ? stops.length : later
}

/** `from` holds the stop; `to` is the other day, or the same day without the stop. */
export function planMove(
  from: readonly Stop[],
  to: readonly Stop[],
  activityId: string,
  index?: number,
): { fromIndex: number; fromOrder: string[]; toOrder: string[] } {
  const fromIndex = from.findIndex((s) => s.id === activityId)
  const at = index ?? positionByTime(to, from[fromIndex]?.suggestedTime ?? null)
  return {
    fromIndex,
    fromOrder: from.filter((s) => s.id !== activityId).map((s) => s.id),
    toOrder: to.map((s) => s.id).toSpliced(at, 0, activityId),
  }
}
