import type { H3Event } from "h3"
import { eq } from "drizzle-orm"
import { db } from "../db"
import { recapShares } from "../db/schema"
import { tokenParamsSchema } from "./recap-share"

/** The frozen snapshot behind a public token, or a 404. */
export async function findSharedRecap(event: H3Event) {
  const { token } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, tokenParamsSchema.parse, "That recap link isn't valid."),
  )
  const share = await db.query.recapShares.findFirst({
    where: eq(recapShares.token, token),
    columns: { snapshot: true, displayName: true, updatedAt: true },
  })
  if (!share) throw createError({ statusCode: 404, message: "This recap isn't shared any more." })
  return share
}
