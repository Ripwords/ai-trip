import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import { isIPv6 } from "node:net"
import { and, count, eq, isNotNull, sql } from "drizzle-orm"
import {
  GUEST_CODE_ALPHABET,
  GUEST_CODE_LENGTH,
  GUEST_PASS_DAYS,
  normalizeGuestCode,
  type GuestLevel,
  type ShareSettings,
} from "../../shared/utils/guest-access"
import { db } from "../db"
import { activityLog, tripCodeAttempts, tripGuestAccess, tripMembers, trips } from "../db/schema"
import { user as userTable } from "../db/schema"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

const DAY_MS = 24 * 60 * 60 * 1000
const SHARE_LINK_TTL_MS = 30 * DAY_MS
export const MAX_GUESTS = 20
export const ADDRESS_LIMIT = { attempts: 5, minutes: 15 }
export const TRIP_LIMIT = { attempts: 50, minutes: 60 }

export function newGuestCode(): string {
  return Array.from(
    { length: GUEST_CODE_LENGTH },
    () => GUEST_CODE_ALPHABET[randomInt(GUEST_CODE_ALPHABET.length)],
  ).join("")
}

const sha256 = (value: string) => createHash("sha256").update(value).digest()
export const hashGuestToken = (token: string) => sha256(token).toString("hex")

export function sameCode(typed: string, code: string): boolean {
  return timingSafeEqual(sha256(normalizeGuestCode(typed)), sha256(code))
}

/** One IPv6 customer holds a whole /64, so those count as one address. */
export function addressBucket(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1]
  let network = mapped ?? address
  if (!mapped && isIPv6(address)) {
    const [head = "", tail] = address.split("%")[0]!.split("::")
    const left = head ? head.split(":") : []
    const right = tail ? tail.split(":") : []
    const gap = tail === undefined ? 0 : 8 - left.length - right.length
    network = [...left, ...Array.from({ length: gap }, () => "0"), ...right]
      .slice(0, 4)
      .map((group) => Number.parseInt(group, 16).toString(16))
      .join(":")
  }
  const key = process.env.BETTER_AUTH_SECRET ?? ""
  return `ip:${createHmac("sha256", key).update(network).digest("hex").slice(0, 32)}`
}

interface ShareColumns {
  shareToken: string | null
  shareExpiresAt: Date | null
}

export function shareIsLive(trip: ShareColumns): boolean {
  return !!trip.shareToken && (!trip.shareExpiresAt || trip.shareExpiresAt > new Date())
}

/** What guests of this trip may do right now, or null when it takes no guests. */
export async function guestLevelFor(tripId: string): Promise<GuestLevel | null> {
  const [row] = await db
    .select({
      level: tripGuestAccess.level,
      shareToken: trips.shareToken,
      shareExpiresAt: trips.shareExpiresAt,
    })
    .from(tripGuestAccess)
    .innerJoin(trips, eq(trips.id, tripGuestAccess.tripId))
    .where(eq(tripGuestAccess.tripId, tripId))
  return row && shareIsLive(row) ? row.level : null
}

export interface Guest {
  id: string
  name: string
  level: GuestLevel
}

export async function findGuest(tripId: string, token: string): Promise<Guest | null> {
  const [row] = await db
    .select({ id: userTable.id, name: userTable.name, expiresAt: tripMembers.expiresAt })
    .from(tripMembers)
    .innerJoin(userTable, eq(userTable.id, tripMembers.userId))
    .where(
      and(
        eq(tripMembers.tripId, tripId),
        eq(tripMembers.guestTokenHash, hashGuestToken(token)),
        eq(tripMembers.status, "active"),
      ),
    )
  if (!row?.expiresAt || row.expiresAt <= new Date()) return null
  const level = await guestLevelFor(tripId)
  return level && { id: row.id, name: row.name, level }
}

/** True when this try is within the limit. Counted before it returns, so parallel tries can't share a slot. */
async function countAttempt(
  tripId: string,
  bucket: string,
  limit: { attempts: number; minutes: number },
): Promise<boolean> {
  const resetsAt = sql`now() + make_interval(mins => ${limit.minutes})`
  const [row] = await db
    .insert(tripCodeAttempts)
    .values({ tripId, bucket, attempts: 1, resetsAt })
    .onConflictDoUpdate({
      target: [tripCodeAttempts.tripId, tripCodeAttempts.bucket],
      set: {
        attempts: sql`case when ${tripCodeAttempts.resetsAt} <= now() then 1 else ${tripCodeAttempts.attempts} + 1 end`,
        resetsAt: sql`case when ${tripCodeAttempts.resetsAt} <= now() then ${resetsAt} else ${tripCodeAttempts.resetsAt} end`,
      },
    })
    .returning({ attempts: tripCodeAttempts.attempts })
  return row!.attempts <= limit.attempts
}

export type JoinResult =
  | { ok: true; tripId: string; level: GuestLevel; token: string; userId: string }
  | { ok: false; reason: "wrong" | "locked" | "full" }

export async function joinAsGuest(args: {
  shareToken: string
  name: string
  code: string
  address: string
}): Promise<JoinResult> {
  const trip = await db.query.trips.findFirst({
    where: eq(trips.shareToken, args.shareToken),
    columns: { id: true, shareToken: true, shareExpiresAt: true },
  })
  if (!trip || !shareIsLive(trip)) return { ok: false, reason: "wrong" }

  const bucket = addressBucket(args.address)
  // The address first: one that is blocked must not use up everyone else's tries.
  if (!(await countAttempt(trip.id, bucket, ADDRESS_LIMIT))) return { ok: false, reason: "locked" }
  if (!(await countAttempt(trip.id, "trip", TRIP_LIMIT))) return { ok: false, reason: "locked" }

  return db.transaction(async (tx): Promise<JoinResult> => {
    // Both locked, so nothing can change between the check and the join. Trip first,
    // as in `saveShare`: the insert below needs that lock too.
    const [current] = await tx
      .select({ shareToken: trips.shareToken })
      .from(trips)
      .where(eq(trips.id, trip.id))
      .for("key share")
    if (current?.shareToken !== args.shareToken) return { ok: false, reason: "wrong" }
    const access = await lockAccess(tx, trip.id)
    if (!access || !sameCode(args.code, access.code)) return { ok: false, reason: "wrong" }

    const [guests] = await tx.select({ n: count() }).from(tripMembers).where(activeGuests(trip.id))
    if (guests!.n >= MAX_GUESTS) return { ok: false, reason: "full" }

    const userId = crypto.randomUUID()
    const token = randomBytes(32).toString("base64url")
    await tx
      .insert(userTable)
      .values({ id: userId, name: args.name, email: `guest-${userId}@guest.invalid` })
    await tx.insert(tripMembers).values({
      tripId: trip.id,
      userId,
      role: "viewer",
      status: "active",
      guestTokenHash: hashGuestToken(token),
      expiresAt: new Date(Date.now() + GUEST_PASS_DAYS * DAY_MS),
    })
    await tx.insert(activityLog).values({
      tripId: trip.id,
      userId,
      action: "member_joined",
      description: "Joined as a guest",
    })
    // A right code is not a guess.
    await tx
      .delete(tripCodeAttempts)
      .where(and(eq(tripCodeAttempts.tripId, trip.id), eq(tripCodeAttempts.bucket, bucket)))
    await tx
      .update(tripCodeAttempts)
      .set({ attempts: sql`greatest(${tripCodeAttempts.attempts} - 1, 0)` })
      .where(and(eq(tripCodeAttempts.tripId, trip.id), eq(tripCodeAttempts.bucket, "trip")))
    return { ok: true, tripId: trip.id, level: access.level, token, userId }
  })
}

const activeGuests = (tripId: string) =>
  and(
    eq(tripMembers.tripId, tripId),
    eq(tripMembers.status, "active"),
    isNotNull(tripMembers.guestTokenHash),
  )

async function lockAccess(tx: Tx, tripId: string) {
  const [row] = await tx
    .select()
    .from(tripGuestAccess)
    .where(eq(tripGuestAccess.tripId, tripId))
    .for("update")
  return row ?? null
}

/** Every guest out, and nothing left to join with. */
async function closeToGuests(tx: Tx, tripId: string) {
  await lockAccess(tx, tripId)
  await tx.update(tripMembers).set({ status: "removed" }).where(activeGuests(tripId))
  await tx.delete(tripGuestAccess).where(eq(tripGuestAccess.tripId, tripId))
}

async function lockShare(tx: Tx, tripId: string): Promise<ShareColumns> {
  const [trip] = await tx
    .select({ shareToken: trips.shareToken, shareExpiresAt: trips.shareExpiresAt })
    .from(trips)
    .where(eq(trips.id, tripId))
    .for("update")
  if (!trip) throw createError({ statusCode: 404, message: "Trip not found" })
  return trip
}

export async function readShare(tripId: string): Promise<ShareSettings> {
  const trip = await db.query.trips.findFirst({
    where: eq(trips.id, tripId),
    columns: { shareToken: true, shareExpiresAt: true },
  })
  if (!trip || !shareIsLive(trip)) return { shareToken: null, expiresAt: null, guests: null }
  const access = await db.query.tripGuestAccess.findFirst({
    where: eq(tripGuestAccess.tripId, tripId),
    columns: { level: true, code: true },
  })
  return {
    shareToken: trip.shareToken,
    expiresAt: trip.shareExpiresAt?.toISOString() ?? null,
    guests: access ?? null,
  }
}

export interface ShareChoice {
  /** Null opens the link to anyone, plan only. */
  guestLevel: GuestLevel | null
  /** Absent keeps the live link's own expiry. */
  expiry?: "30d" | "never"
}

/** Start sharing, or change what a live link allows. A live link keeps its address and code. */
export async function saveShare(tripId: string, choice: ShareChoice): Promise<void> {
  await db.transaction(async (tx) => {
    const trip = await lockShare(tx, tripId)
    const live = shareIsLive(trip)
    // An old link that ran out must not let its guests back in through the new one.
    if (!live || choice.guestLevel === null) await closeToGuests(tx, tripId)

    if (!live || choice.expiry) {
      await tx
        .update(trips)
        .set({
          shareToken: live ? trip.shareToken : crypto.randomUUID(),
          shareExpiresAt:
            choice.expiry === "never" ? null : new Date(Date.now() + SHARE_LINK_TTL_MS),
        })
        .where(eq(trips.id, tripId))
    }
    if (choice.guestLevel !== null) {
      await tx
        .insert(tripGuestAccess)
        .values({ tripId, level: choice.guestLevel, code: newGuestCode() })
        .onConflictDoUpdate({
          target: tripGuestAccess.tripId,
          set: { level: choice.guestLevel },
        })
    }
  })
}

export async function stopSharing(tripId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockShare(tx, tripId)
    await closeToGuests(tx, tripId)
    await tx
      .update(trips)
      .set({ shareToken: null, shareExpiresAt: null })
      .where(eq(trips.id, tripId))
  })
}

/** A new code for people still to join. Guests already in stay in. */
export async function renewGuestCode(tripId: string, tx?: Tx): Promise<void> {
  await (tx ?? db)
    .update(tripGuestAccess)
    .set({ code: newGuestCode() })
    .where(eq(tripGuestAccess.tripId, tripId))
}
