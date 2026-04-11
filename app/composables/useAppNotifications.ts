import { Capacitor } from "@capacitor/core"
import { PushNotifications } from "@capacitor/push-notifications"

export function useAppNotifications() {
  const registered = ref(false)

  async function register() {
    if (!Capacitor.isNativePlatform() || registered.value) return

    const permission = await PushNotifications.requestPermissions()
    if (permission.receive !== "granted") return

    await PushNotifications.register()

    PushNotifications.addListener("registration", async (token) => {
      const platform = Capacitor.getPlatform() as "ios" | "android"
      await $fetch("/api/notifications/register", {
        method: "POST",
        body: { token: token.value, platform },
      })
      registered.value = true
    })

    PushNotifications.addListener("registrationError", (error) => {
      console.error("Push registration failed:", error)
    })

    PushNotifications.addListener("pushNotificationReceived", (notification) => {
      console.log("Push received:", notification)
    })

    PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      const tripId = action.notification.data?.tripId
      if (tripId) {
        navigateTo(`/trips/${tripId}`)
      }
    })
  }

  return { register, registered }
}
