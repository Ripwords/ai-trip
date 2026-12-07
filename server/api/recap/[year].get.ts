import { and, eq } from "drizzle-orm"
import { db } from "../../db"
import { recapShares } from "../../db/schema"
import { loadRecapInput } from "../../lib/recap-data"
import { shareUrl, yearParamsSchema } from "../../lib/recap-share"
import { buildYearRecap, qualifyingYears } from "#shared/utils/recap"

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { year } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, yearParamsSchema.parse, "That isn't a year we can show."),
  )
  const now = new Date()
  const input = await loadRecapInput(session.user.id)
  const years = qualifyingYears(input, now)
  if (!years.includes(year)) {
    throw createError({ statusCode: 404, message: `No travel recorded for ${year} yet.` })
  }

  const share = await db.query.recapShares.findFirst({
    where: and(eq(recapShares.userId, session.user.id), eq(recapShares.year, year)),
    columns: { token: true, displayName: true },
  })

  return {
    recap: buildYearRecap(input, year, now),
    years,
    share: share ? { url: shareUrl(event, share.token), displayName: share.displayName } : null,
  }
})
