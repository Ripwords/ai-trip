import { and, eq, isNull } from "drizzle-orm"
import { createError, getCookie, getRouterParam, setCookie, type H3Event } from "h3"
import {
  allowsLevel,
  GUEST_PASS_DAYS,
  GUEST_TRIPS_COOKIE,
  readGuestTrips,
  type GuestLevel,
} from "../../shared/utils/guest-access"
import { db } from "../db"
import { tripMembers, trips } from "../db/schema"
import { auth } from "../lib/auth"
import { findGuest, type Guest } from "../lib/guest-access"
import { requireAuth } from "./auth"

const secure = process.env.NODE_ENV === "production"
/** One pass per trip, so joining a second trip doesn't end the first. */
const passName = (tripId: string) =>
  `${secure ? "__Secure-" : ""}ai-trip.guest.${tripId.toLowerCase()}`

export interface TripVisitor {
  user: { id: string; name: string }
  /** What the guest may do. Null for someone with an account. */
  guest: GuestLevel | null
}

async function isMember(tripId: string, userId: string): Promise<boolean> {
  const trip = await db.query.trips.findFirst({
    where: eq(trips.id, tripId),
    columns: { userId: true },
  })
  if (trip?.userId === userId) return true
  const member = await db.query.tripMembers.findFirst({
    where: and(
      eq(tripMembers.tripId, tripId),
      eq(tripMembers.userId, userId),
      eq(tripMembers.status, "active"),
      isNull(tripMembers.guestTokenHash),
    ),
    columns: { id: true },
  })
  return !!member
}

/** The account's own membership wins; otherwise the guest pass this browser holds for the trip. */
export async function findTripPerson(
  event: H3Event,
  tripId: string,
): Promise<{ member: { id: string; name: string } } | { guest: Guest } | null> {
  const session = await auth.api.getSession({ headers: event.headers })
  if (session && (await isMember(tripId, session.user.id))) return { member: session.user }
  const pass = getCookie(event, passName(tripId))
  const guest = pass ? await findGuest(tripId, pass) : null
  return guest && { guest }
}

/**
 * `requireAuth` for the few routes a guest may use. Every other route calls
 * `requireAuth`, which knows nothing of guests and answers 401.
 *
 * It says who is asking, not that they may: `requireTripAccess` still follows.
 * `tripId` is for routes without one in their path.
 */
export async function requireTripVisitor(
  event: H3Event,
  needs: Exclude<GuestLevel, "plan">,
  tripId: string | undefined = getRouterParam(event, "id"),
): Promise<TripVisitor> {
  const pass = tripId && getCookie(event, passName(tripId))
  if (!tripId || !pass) return { user: (await requireAuth(event)).user, guest: null }

  const person = await findTripPerson(event, tripId)
  // 404 is also what tells the browser to drop its offline copy of the trip.
  if (!person) throw createError({ statusCode: 404, message: "Trip not found" })
  if ("member" in person) return { user: person.member, guest: null }

  const { id, name, level } = person.guest
  if (!allowsLevel(level, needs)) {
    throw createError({ statusCode: 403, message: "Guests can't do this on this trip" })
  }
  return { user: { id, name }, guest: level }
}

const MAX_REMEMBERED = 10

export function giveGuestPass(
  event: H3Event,
  pass: { tripId: string; token: string; shareToken: string },
): void {
  const cookie = {
    path: "/",
    sameSite: "lax",
    secure,
    maxAge: GUEST_PASS_DAYS * 24 * 60 * 60,
  } as const
  setCookie(event, passName(pass.tripId), pass.token, { ...cookie, httpOnly: true })
  const others = Object.entries(readGuestTrips(getCookie(event, GUEST_TRIPS_COOKIE)))
    .filter(([tripId]) => tripId !== pass.tripId)
    .slice(1 - MAX_REMEMBERED)
  const remembered = Object.fromEntries([...others, [pass.tripId, pass.shareToken]])
  setCookie(event, GUEST_TRIPS_COOKIE, JSON.stringify(remembered), cookie)
}
