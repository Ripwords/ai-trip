import { eq } from "drizzle-orm"
import { db } from "../../db"
import { calendarFeeds } from "../../db/schema"
import type { CalendarFeedStatus } from "../../../shared/utils/calendar-feed"
import { calendarFeedUrl } from "../../lib/calendar-feed-url"

export default defineEventHandler(async (event): Promise<CalendarFeedStatus> => {
  const session = await requireAuth(event)
  const feed = await db.query.calendarFeeds.findFirst({
    where: eq(calendarFeeds.userId, session.user.id),
    columns: { token: true },
  })
  return feed ? { enabled: true, url: calendarFeedUrl(event, feed.token) } : { enabled: false }
})
