import { eq } from "drizzle-orm"
import { db } from "../../db"
import { deviceTokens } from "../../db/schema"
import { z } from "zod"

const bodySchema = z.object({
  token: z.string().min(1),
  platform: z.enum(["ios", "android"]),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const body = await readValidatedBody(event, bodySchema.parse)

  const existing = await db
    .select({ id: deviceTokens.id })
    .from(deviceTokens)
    .where(eq(deviceTokens.token, body.token))
    .limit(1)

  if (existing.length > 0) {
    await db
      .update(deviceTokens)
      .set({ userId: session.user.id, platform: body.platform, updatedAt: new Date() })
      .where(eq(deviceTokens.token, body.token))
  } else {
    await db.insert(deviceTokens).values({
      userId: session.user.id,
      token: body.token,
      platform: body.platform,
    })
  }

  return { ok: true }
})
