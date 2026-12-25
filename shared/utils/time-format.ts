/**
 * Formats a 24hr time string (HH:MM) to 12hr format (h:mm a).
 * Returns the original string if it can't be parsed.
 */
export function formatTime12h(time: string | null | undefined): string {
  if (!time) return ""
  const parsed = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time)
  if (!parsed) return time
  const hour = Number(parsed[1])
  if (hour > 23) return time
  return `${hour % 12 || 12}:${parsed[2]} ${hour < 12 ? "AM" : "PM"}`
}
