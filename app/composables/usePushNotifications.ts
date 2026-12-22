import type { NotificationSettings } from "#shared/utils/notifications"

const DEVICES = "/api/user/notifications/devices"

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager?.getSubscription()) ?? null
}

async function isMine(endpoint: string): Promise<boolean> {
  const { mine } = await $fetch(`${DEVICES}/mine`, { method: "POST", body: { endpoint } })
  return mine
}

/** `ready` waits forever when the worker never registered. */
async function workerReady(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("No service worker")), 10_000)
    }),
  ])
}

/** Whether this device gets notifications, and turning that on and off. */
export function usePushNotifications(settings: Ref<NotificationSettings | null | undefined>) {
  /** Null until the browser has been asked. */
  const standing = ref<PushStanding | null>(null)
  const busy = ref(false)
  const toast = useToast()

  async function check() {
    const subscription = await currentSubscription()
      .then((found) => subscriptionOf(found, isMine))
      .catch(() => null)
    standing.value = pushStanding(readPushDevice(), subscription !== null)
  }
  onMounted(check)

  async function turnOn() {
    if (!settings.value?.available) return
    busy.value = true
    try {
      // First, while the tap still counts: iOS ignores a later request.
      if ((await Notification.requestPermission()) !== "granted") return
      const registration = await workerReady()
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(settings.value.publicKey),
      })
      try {
        await $fetch(DEVICES, { method: "POST", body: subscription.toJSON() })
      } catch (error) {
        await subscription.unsubscribe()
        throw error
      }
      toast.success("Notifications are on for this device")
    } catch (error: unknown) {
      console.error("Turning on notifications failed:", error)
      toast.error("Couldn't turn on notifications. Please try again.")
    } finally {
      await check()
      busy.value = false
    }
  }

  async function turnOff() {
    busy.value = true
    try {
      await forgetThisDevice()
    } catch (error: unknown) {
      console.error("Turning off notifications failed:", error)
      toast.error("Couldn't turn off notifications. Please try again.")
    } finally {
      await check()
      busy.value = false
    }
  }

  return { standing, busy, turnOn, turnOff }
}

/** The browser goes first: without its subscription nothing can arrive. */
export async function forgetThisDevice() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await subscription.unsubscribe()
  await $fetch(DEVICES, { method: "DELETE", body: { endpoint: subscription.endpoint } })
}
