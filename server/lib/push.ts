import { eq } from "drizzle-orm"
import { db } from "../db"
import { deviceTokens } from "../db/schema"

export async function sendPushNotification(
  userId: string,
  notification: { title: string; body: string; data?: Record<string, string> },
) {
  const tokens = await db
    .select({ token: deviceTokens.token, platform: deviceTokens.platform })
    .from(deviceTokens)
    .where(eq(deviceTokens.userId, userId))

  if (tokens.length === 0) return

  const fcmKey = process.env.FCM_SERVER_KEY
  if (!fcmKey) {
    console.warn("FCM_SERVER_KEY not set — skipping push notification")
    return
  }

  for (const { token } of tokens) {
    try {
      await $fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${fcmKey}`,
          "Content-Type": "application/json",
        },
        body: {
          to: token,
          notification: {
            title: notification.title,
            body: notification.body,
          },
          data: notification.data ?? {},
        },
      })
    } catch (error) {
      console.error(`Failed to send push to token ${token.slice(0, 10)}...`, error)
      if ((error as { status?: number }).status === 404) {
        await db.delete(deviceTokens).where(eq(deviceTokens.token, token))
      }
    }
  }
}
