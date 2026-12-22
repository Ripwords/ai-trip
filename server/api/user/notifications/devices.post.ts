import "zod/compile"
import { z } from "zod"
import { isPushServiceUrl } from "../../../../shared/utils/notifications"
import { db } from "../../../db"
import { pushSubscriptions } from "../../../db/schema"

const key = z
  .string()
  .max(200)
  .regex(/^[\w-]+=*$/)

const bodySchema = z.object({
  endpoint: z.string().max(2000).refine(isPushServiceUrl, "Unknown push service"),
  keys: z.object({ p256dh: key, auth: key }),
})

/** Turns notifications on for this browser. A shared phone follows whoever turned it on last. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { endpoint, keys } = await readValidatedBody(event, bodySchema.parse)
  const row = { userId: session.user.id, p256dh: keys.p256dh, auth: keys.auth }
  await db
    .insert(pushSubscriptions)
    .values({ endpoint, ...row })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row })
  return { success: true }
})
