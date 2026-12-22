export type PushStanding = "unsupported" | "install-first" | "blocked" | "off" | "on"

export interface PushDevice {
  ios: boolean
  /** Opened from the Home Screen rather than in a browser tab. */
  installed: boolean
  supported: boolean
  permission: NotificationPermission
}

export function pushStanding(device: PushDevice, subscribed: boolean): PushStanding {
  if (device.ios && !device.installed) return "install-first"
  if (!device.supported) return "unsupported"
  if (device.permission === "denied") return "blocked"
  return device.permission === "granted" && subscribed ? "on" : "off"
}

export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const binary = atob(key.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

/** iPads call themselves Macs, but no Mac has a touch screen. */
export function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  )
}

export function isInstalledApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
  )
}

export function readPushDevice(): PushDevice {
  const supported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  return {
    ios: isIos(),
    installed: isInstalledApp(),
    supported,
    permission: supported ? Notification.permission : "default",
  }
}

/**
 * The browser keeps one subscription per device, whoever is signed in. One left
 * by someone else is ended here, or their trips would keep arriving.
 */
export async function subscriptionOf<T extends Pick<PushSubscription, "endpoint" | "unsubscribe">>(
  subscription: T | null,
  isMine: (endpoint: string) => Promise<boolean>,
): Promise<T | null> {
  if (!subscription) return null
  if (await isMine(subscription.endpoint).catch(() => true)) return subscription
  await subscription.unsubscribe()
  return null
}
