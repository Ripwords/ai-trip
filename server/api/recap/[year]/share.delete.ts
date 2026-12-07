import { and, eq } from "drizzle-orm"
import { db } from "../../../db"
import { recapShares } from "../../../db/schema"
import { yearParamsSchema } from "../../../lib/recap-share"

/** Deletes the row: sharing again later issues a new link, never this one. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { year } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, yearParamsSchema.parse, "That isn't a year we can show."),
  )
  await db
    .delete(recapShares)
    .where(and(eq(recapShares.userId, session.user.id), eq(recapShares.year, year)))
  return { ok: true }
})
