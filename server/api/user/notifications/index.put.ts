import "zod/compile"
import { z } from "zod"
import { NOTIFICATION_KINDS } from "../../../../shared/utils/notifications"
import { db } from "../../../db"
import { notificationPreferences } from "../../../db/schema"

const bodySchema = z.object({
  muted: z.array(z.enum(NOTIFICATION_KINDS)).max(NOTIFICATION_KINDS.length),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const body = await readValidatedBody(event, bodySchema.parse)
  const muted = [...new Set(body.muted)]
  await db
    .insert(notificationPreferences)
    .values({ userId: session.user.id, muted })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: { muted } })
  return { muted }
})
