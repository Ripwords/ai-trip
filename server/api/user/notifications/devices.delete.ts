import "zod/compile"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "../../../db"
import { pushSubscriptions } from "../../../db/schema"

const bodySchema = z.object({ endpoint: z.string().max(2000) })

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { endpoint } = await readValidatedBody(event, bodySchema.parse)
  await db
    .delete(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, session.user.id)),
    )
  return { success: true }
})
