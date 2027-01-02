export const GUEST_LEVELS = ["plan", "view", "edit"] as const
/** What a guest may do: see days and places, see everything, or change stops too. */
export type GuestLevel = (typeof GUEST_LEVELS)[number]

export function allowsLevel(has: GuestLevel, needs: GuestLevel): boolean {
  return GUEST_LEVELS.indexOf(has) >= GUEST_LEVELS.indexOf(needs)
}

/** No 0, O, 1, I or L, which are easy to mix up when read aloud. */
export const GUEST_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
export const GUEST_CODE_LENGTH = 8

/** "abcd-2345" and "ABCD 2345" are the same code. */
export function normalizeGuestCode(typed: string): string {
  return typed.toUpperCase().replace(/[\s-]/g, "")
}

export function formatGuestCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/**
 * Readable by the page, unlike the guest pass itself. Says which trips this
 * browser joined as a guest and the link to go back to. It grants nothing.
 */
export const GUEST_TRIPS_COOKIE = "plantrip-guest-trips"
export type GuestTrips = Record<string, string>

export const GUEST_PASS_DAYS = 180

/** The owner's view of the share link. */
export interface ShareSettings {
  shareToken: string | null
  expiresAt: string | null
  /** Null when anyone with the link can see the plan. */
  guests: { level: GuestLevel; code: string } | null
}

export function readGuestTrips(cookie: unknown): GuestTrips {
  try {
    const value: unknown = typeof cookie === "string" ? JSON.parse(cookie) : cookie
    if (typeof value !== "object" || value === null) return {}
    return Object.fromEntries(
      Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string"),
    )
  } catch {
    return {}
  }
}
