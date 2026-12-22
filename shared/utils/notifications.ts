export const NOTIFICATION_KINDS = ["invites", "companions", "trips", "flights", "passport"] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export const NOTIFICATION_KIND_COPY: Record<NotificationKind, { label: string; detail: string }> = {
  invites: { label: "Trip invites", detail: "When someone invites you to their trip" },
  companions: {
    label: "Travel companions",
    detail: "When someone joins your trip or comments on a stop",
  },
  trips: { label: "Trip reminders", detail: "A week before you go, and the day before" },
  flights: { label: "Flights", detail: "The day before each flight" },
  passport: { label: "Passport expiry", detail: "6, 3 and 1 month before a passport expires" },
}

/** What the service worker receives. `url` is a path in this app. */
export interface PushPayload {
  title: string
  body: string
  url: string
  /** A newer notification with the same tag replaces the older one. */
  tag: string
}

export type NotificationSettings =
  | { available: false }
  | { available: true; publicKey: string; muted: NotificationKind[] }

const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "jmt17.google.com", // Google, for some Chrome builds
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
]

/** The server posts to this URL, so an address nobody recognises is refused. */
export function isPushServiceUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const { protocol, hostname, port, username } = new URL(value)
  return (
    protocol === "https:" &&
    port === "" &&
    username === "" &&
    PUSH_SERVICES.some((host) => hostname === host || hostname.endsWith(`.${host}`))
  )
}
