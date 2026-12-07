import { eq } from "drizzle-orm"
import { db } from "../../db"
import { calendarFeeds } from "../../db/schema"
import type { CalendarFeedStatus } from "../../../shared/utils/calendar-feed"

export default defineEventHandler(async (event): Promise<CalendarFeedStatus> => {
  const session = await requireAuth(event)
  await db.delete(calendarFeeds).where(eq(calendarFeeds.userId, session.user.id))
  return { enabled: false }
})
