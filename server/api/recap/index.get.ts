import { eq } from "drizzle-orm"
import { db } from "../../db"
import { recapShares } from "../../db/schema"
import { loadRecapInput } from "../../lib/recap-data"
import { shareUrl } from "../../lib/recap-share"
import { buildYearRecap, qualifyingYears, type RecapOverview } from "#shared/utils/recap"

/**
 * Every year's recap in one response. Building a recap is pure arithmetic
 * over rows already loaded, so all years cost the same queries as one, and
 * switching years on the page needs no further request.
 */
export default defineEventHandler(async (event): Promise<RecapOverview> => {
  const session = await requireAuth(event)
  const now = new Date()
  const [input, shares] = await Promise.all([
    loadRecapInput(session.user.id),
    db
      .select({
        year: recapShares.year,
        token: recapShares.token,
        displayName: recapShares.displayName,
      })
      .from(recapShares)
      .where(eq(recapShares.userId, session.user.id)),
  ])
  const years = qualifyingYears(input, now)
  return {
    years,
    recaps: Object.fromEntries(years.map((y) => [y, buildYearRecap(input, y, now)])),
    shares: Object.fromEntries(
      shares.map((s) => [s.year, { url: shareUrl(event, s.token), displayName: s.displayName }]),
    ),
  }
})
