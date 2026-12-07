import { eq } from "drizzle-orm"
import { db } from "../../db"
import { calendarFeeds } from "../../db/schema"
import { hashFeedToken, serializeICalendar } from "../../lib/calendar-feed"
import { loadFeedEvents } from "../../lib/calendar-feed-data"

const TOKEN = /^([A-Za-z0-9_-]{43})(?:\.ics)?$/

/**
 * The public calendar subscription. No session: calendar apps fetch this from
 * their own servers, so the unguessable token in the path is the credential.
 */
export default defineEventHandler(async (event) => {
  const match = TOKEN.exec(getRouterParam(event, "token") ?? "")
  const feed = match?.[1]
    ? await db.query.calendarFeeds.findFirst({
        where: eq(calendarFeeds.tokenHash, hashFeedToken(match[1])),
        columns: { userId: true },
      })
    : undefined
  if (!feed) throw createError({ statusCode: 404, message: "Calendar feed not found" })

  const now = new Date()
  const events = await loadFeedEvents(feed.userId, now)
  setResponseHeaders(event, {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'inline; filename="plantrip.ics"',
    "Cache-Control": "private, max-age=300",
  })
  return serializeICalendar(events, now)
})
