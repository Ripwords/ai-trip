/** True when a timed stop starts before a timed stop that comes earlier in the day. */
export function timesOutOfOrder(stops: { suggestedTime: string | null }[]): boolean {
  let latest = -1
  for (const { suggestedTime } of stops) {
    const match = suggestedTime?.match(/^(\d{1,2}):(\d{2})/)
    if (!match) continue
    const minutes = Number(match[1]) * 60 + Number(match[2])
    if (minutes < latest) return true
    latest = minutes
  }
  return false
}
