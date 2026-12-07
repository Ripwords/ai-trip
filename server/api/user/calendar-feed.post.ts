import { db } from "../../db"
import { calendarFeeds } from "../../db/schema"
import { generateFeedToken, hashFeedToken } from "../../lib/calendar-feed"
import type { CalendarFeedStatus } from "../../../shared/utils/calendar-feed"
import { calendarFeedUrl } from "../../lib/calendar-feed-url"

/** Turns the feed on, or resets it: either way the user gets a fresh token. */
export default defineEventHandler(async (event): Promise<CalendarFeedStatus> => {
  const session = await requireAuth(event)
  const token = generateFeedToken()
  const tokenHash = hashFeedToken(token)

  await db
    .insert(calendarFeeds)
    .values({ userId: session.user.id, token, tokenHash })
    .onConflictDoUpdate({
      target: calendarFeeds.userId,
      set: { token, tokenHash, createdAt: new Date() },
    })

  return { enabled: true, url: calendarFeedUrl(event, token) }
})
