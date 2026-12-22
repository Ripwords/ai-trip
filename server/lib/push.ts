import { and, eq, inArray, sql } from "drizzle-orm"
import { sendNotification } from "web-push"
import type { NotificationKind, PushPayload } from "../../shared/utils/notifications"
import { db } from "../db"
import { notificationLog, notificationPreferences, pushSubscriptions } from "../db/schema"
import { vapidDetails } from "./push-config"

export interface Device {
  id: string
  userId: string
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushDeps {
  /** Devices of these people, leaving out anyone who muted this kind. */
  devices(userIds: string[], kind: NotificationKind): Promise<Device[]>
  remove(ids: string[]): Promise<void>
  /** True for the first caller only. */
  claim(userId: string, key: string): Promise<boolean>
  send(device: Device, payload: PushPayload): Promise<void>
}

const SEND_TIMEOUT_MS = 5_000
/** Later than this "tomorrow" may be wrong, so an unreachable phone never gets it. */
const KEEP_TRYING_SECONDS = 6 * 60 * 60

export const liveDeps: PushDeps = {
  async devices(userIds, kind) {
    if (!vapidDetails()) return []
    return db
      .select({
        id: pushSubscriptions.id,
        userId: pushSubscriptions.userId,
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
      })
      .from(pushSubscriptions)
      .leftJoin(
        notificationPreferences,
        eq(notificationPreferences.userId, pushSubscriptions.userId),
      )
      .where(
        and(
          inArray(pushSubscriptions.userId, userIds),
          sql`not (${kind} = any(coalesce(${notificationPreferences.muted}, '{}')))`,
        ),
      )
  },
  async remove(ids) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, ids))
  },
  async claim(userId, key) {
    const rows = await db
      .insert(notificationLog)
      .values({ userId, key })
      .onConflictDoNothing()
      .returning({ key: notificationLog.key })
    return rows.length > 0
  },
  async send(device, payload) {
    const vapid = vapidDetails()
    if (!vapid) throw new Error("VAPID keys are not set")
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(payload),
      { vapidDetails: vapid, TTL: KEEP_TRYING_SECONDS, timeout: SEND_TIMEOUT_MS },
    )
  },
}

function isGone(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return false
  return error.statusCode === 404 || error.statusCode === 410
}

async function deliver(devices: Device[], payload: PushPayload, deps: PushDeps): Promise<number> {
  const results = await Promise.allSettled(devices.map((device) => deps.send(device, payload)))
  const gone: string[] = []
  let delivered = 0
  results.forEach((result, i) => {
    if (result.status === "fulfilled") delivered++
    else if (isGone(result.reason)) gone.push(devices[i]!.id)
    // The endpoint is a secret, so only the reason is logged.
    else console.error("[push] A device was not reached:", String(result.reason))
  })
  if (gone.length > 0) await deps.remove(gone)
  return delivered
}

/**
 * Tells people something, on every device they allowed. Returns how many were
 * reached. Never throws: a notification must not undo the action it reports.
 */
export async function notify(
  userIds: string[],
  kind: NotificationKind,
  payload: PushPayload,
  deps: PushDeps = liveDeps,
): Promise<number> {
  if (userIds.length === 0) return 0
  try {
    return await deliver(await deps.devices(userIds, kind), payload, deps)
  } catch (error) {
    console.error("[push] Notification failed:", error)
    return 0
  }
}

/**
 * Like `notify`, for scheduled jobs: each `key` goes out at most once. It is
 * claimed before sending, so a crash loses one reminder and never repeats one.
 */
export async function remind(
  userId: string,
  key: string,
  kind: NotificationKind,
  payload: PushPayload,
  deps: PushDeps = liveDeps,
): Promise<boolean> {
  try {
    const devices = await deps.devices([userId], kind)
    if (devices.length === 0 || !(await deps.claim(userId, key))) return false
    return (await deliver(devices, payload, deps)) > 0
  } catch (error) {
    console.error("[push] Reminder failed:", error)
    return false
  }
}
