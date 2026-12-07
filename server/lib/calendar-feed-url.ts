import { getRequestURL, type H3Event } from "h3"

export function calendarFeedUrl(event: H3Event, token: string): string {
  return `${getRequestURL(event).origin}/api/calendar/${token}.ics`
}
