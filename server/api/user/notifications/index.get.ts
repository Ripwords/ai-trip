import type { NotificationSettings } from "../../../../shared/utils/notifications"
import { vapidDetails } from "../../../lib/push-config"
import { mutedKinds } from "../../../lib/reminder-data"

export default defineEventHandler(async (event): Promise<NotificationSettings> => {
  const session = await requireAuth(event)
  const vapid = vapidDetails()
  if (!vapid) return { available: false }
  return {
    available: true,
    publicKey: vapid.publicKey,
    muted: await mutedKinds(session.user.id),
  }
})
