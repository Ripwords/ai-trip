import { and, eq } from "drizzle-orm"
import { db } from "../../../db"
import { recapShares } from "../../../db/schema"
import { loadRecapInput } from "../../../lib/recap-data"
import {
  newShareToken,
  shareBodySchema,
  shareUrl,
  yearParamsSchema,
} from "../../../lib/recap-share"
import { buildYearRecap, qualifyingYears } from "#shared/utils/recap"

/**
 * Share a year, or refresh a live share: the snapshot is recomputed now and
 * the existing token kept, so a link already posted keeps working.
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { year } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, yearParamsSchema.parse, "That isn't a year we can show."),
  )
  const { displayName } = await readValidatedBody(event, shareBodySchema.parse)
  const now = new Date()
  const input = await loadRecapInput(session.user.id)
  if (!qualifyingYears(input, now).includes(year)) {
    throw createError({ statusCode: 404, message: `No travel recorded for ${year} yet.` })
  }
  const snapshot = buildYearRecap(input, year, now)

  const existing = await db.query.recapShares.findFirst({
    where: and(eq(recapShares.userId, session.user.id), eq(recapShares.year, year)),
    columns: { token: true },
  })
  const token = existing?.token ?? newShareToken()
  await db
    .insert(recapShares)
    .values({ userId: session.user.id, year, token, displayName, snapshot })
    .onConflictDoUpdate({
      target: [recapShares.userId, recapShares.year],
      set: { displayName, snapshot, updatedAt: now },
    })

  return { url: shareUrl(event, token), displayName }
})
