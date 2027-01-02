/**
 * Joining, limits and removal against a real Postgres. Opt-in, and it only touches its own user:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/lib/guest-access.db.test.ts
 */
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"
import { eq } from "drizzle-orm"

const { db } = await import("../db")
const { tripCodeAttempts, tripMembers, trips, user } = await import("../db/schema")
const guests = await import("./guest-access")
const { softRemoveTripMember } = await import("./trip-members")
const { requireTripAccess } = await import("../utils/trip-access")

const RUN = process.env.STAYS_DB_TEST === "1"
const ownerId = "guest-access-db-test-user"

describe("guest access in a real database", { skip: !RUN }, () => {
  let tripId = ""
  const removeAll = async () => {
    await db.delete(user).where(eq(user.id, ownerId))
  }
  before(async () => {
    await removeAll()
    await db.insert(user).values({ id: ownerId, name: "Owner", email: `${ownerId}@example.test` })
  })
  after(removeAll)
  beforeEach(async () => {
    await db.delete(trips).where(eq(trips.userId, ownerId))
    const [trip] = await db
      .insert(trips)
      .values({
        userId: ownerId,
        destination: "Taipei",
        startDate: "2027-01-10",
        endDate: "2027-01-11",
      })
      .returning()
    tripId = trip!.id
  })

  async function open(guestLevel: "plan" | "view" | "edit" = "view") {
    await guests.saveShare(tripId, { guestLevel, expiry: "30d" })
    const share = await guests.readShare(tripId)
    return { shareToken: share.shareToken!, code: share.guests!.code }
  }
  let address = 1
  async function join(link: { shareToken: string; code: string }, name = "Mei") {
    const result = await guests.joinAsGuest({ ...link, name, address: `203.0.113.${address++}` })
    if (!result.ok) throw new Error(result.reason)
    return result
  }
  const memberId = async (userId: string) =>
    (await db.query.tripMembers.findFirst({ where: eq(tripMembers.userId, userId) }))!.id

  it("lets in the right code only, and keeps the code encrypted", async () => {
    const link = await open()
    const wrong = await guests.joinAsGuest({
      shareToken: link.shareToken,
      code: "22222222",
      name: "X",
      address: "198.51.100.1",
    })
    assert.deepEqual(wrong, { ok: false, reason: "wrong" })
    const joined = await join(link)
    assert.equal((await guests.findGuest(tripId, joined.token))?.name, "Mei")
    assert.equal(await guests.findGuest(tripId, "nope"), null)
    const stored = JSON.stringify(
      (await db.execute(`select code from trip_guest_access where trip_id = '${tripId}'`)).rows,
    )
    assert.equal(stored.includes(link.code), false)
  })

  it("compares only 5 of 40 guesses sent at once from one address", async () => {
    const link = await open()
    const results = await Promise.all(
      Array.from({ length: 40 }, () =>
        guests.joinAsGuest({
          shareToken: link.shareToken,
          code: "22222222",
          name: "X",
          address: "198.51.100.7",
        }),
      ),
    )
    const count = (reason: string) => results.filter((r) => !r.ok && r.reason === reason).length
    assert.equal(count("wrong"), 5)
    assert.equal(count("locked"), 35)
    // The right code doesn't help a blocked address, and others can still join.
    const late = await guests.joinAsGuest({ ...link, name: "X", address: "198.51.100.7" })
    assert.deepEqual(late, { ok: false, reason: "locked" })
    await join(link)
    const rows = await db.select().from(tripCodeAttempts).where(eq(tripCodeAttempts.tripId, tripId))
    assert.equal(rows.find((r) => r.bucket === "trip")?.attempts, 5)
  })

  it("stops joining after 50 wrong codes from many addresses, without ending anyone's access", async () => {
    const link = await open()
    const inside = await join(link)
    await Promise.all(
      Array.from({ length: 55 }, (_, i) =>
        guests.joinAsGuest({
          shareToken: link.shareToken,
          code: "22222222",
          name: "X",
          address: `10.0.0.${i}`,
        }),
      ),
    )
    await assert.rejects(join(link), /locked/)
    assert.ok(await guests.findGuest(tripId, inside.token))
    await db
      .update(tripCodeAttempts)
      .set({ resetsAt: new Date(0) })
      .where(eq(tripCodeAttempts.tripId, tripId))
    await join(link)
  })

  it("applies a new level to guests already in", async () => {
    const link = await open("edit")
    const { userId, token } = await join(link)
    assert.equal((await requireTripAccess(tripId, userId)).role, "editor")
    await guests.saveShare(tripId, { guestLevel: "view" })
    assert.equal((await requireTripAccess(tripId, userId)).role, "viewer")
    await assert.rejects(requireTripAccess(tripId, userId, ["owner", "editor"]))
    await guests.saveShare(tripId, { guestLevel: "plan" })
    await assert.rejects(requireTripAccess(tripId, userId), /not found/)
    assert.equal((await guests.findGuest(tripId, token))?.level, "plan")
    const share = await guests.readShare(tripId)
    assert.equal(share.shareToken, link.shareToken)
    assert.equal(share.guests?.code, link.code)
  })

  it("puts out a removed guest at once and changes the code for next time", async () => {
    const link = await open()
    const mei = await join(link)
    const ken = await join(link, "Ken")
    const removed = await softRemoveTripMember({
      tripId,
      tripMemberId: await memberId(mei.userId),
      removerUserId: ownerId,
    })
    assert.equal(removed.codeChanged, true)
    assert.equal(await guests.findGuest(tripId, mei.token), null)
    await assert.rejects(requireTripAccess(tripId, mei.userId), /not found/)
    await assert.rejects(join(link), /wrong/)
    assert.ok(await guests.findGuest(tripId, ken.token))
  })

  it("never lets a guest back in through a later link", async () => {
    for (const end of ["stop", "open", "expire"] as const) {
      const { token } = await join(await open())
      if (end === "stop") await guests.stopSharing(tripId)
      if (end === "open") await guests.saveShare(tripId, { guestLevel: null })
      if (end === "expire")
        await db
          .update(trips)
          .set({ shareExpiresAt: new Date(0) })
          .where(eq(trips.id, tripId))
      assert.equal(await guests.findGuest(tripId, token), null, end)
      await open()
      assert.equal(await guests.findGuest(tripId, token), null, `${end}, then shared again`)
      await guests.stopSharing(tripId)
    }
  })

  it("holds at most 20 guests, however many join at once", async () => {
    const link = await open()
    const results = await Promise.allSettled(Array.from({ length: 26 }, () => join(link)))
    assert.equal(results.filter((r) => r.status === "fulfilled").length, guests.MAX_GUESTS)
  })

  it("survives joins and setting changes at the same time", async () => {
    const link = await open()
    await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        i % 3 ? join(link) : guests.saveShare(tripId, { guestLevel: "edit", expiry: "never" }),
      ),
    ).then((all) => assert.ok(all.every((r) => r.status === "fulfilled")))
  })
})
