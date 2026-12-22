/**
 * Who gets which reminder, against a real Postgres. Opt-in like
 * pins.db.test.ts, and it only touches its own users:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/lib/notifications.db.test.ts
 */
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

const { inArray } = await import("drizzle-orm")
const { db } = await import("../db")
const schema = await import("../db/schema")
const { liveDeps } = await import("./push")
const { mutedKinds, nearbyFlights, ownsDevice, upcomingTrips } = await import("./reminder-data")

const RUN = process.env.STAYS_DB_TEST === "1"
const ana = "push-db-test-ana"
const ben = "push-db-test-ben"
const TODAY = "2031-03-09"

describe("notifications in a real database", { skip: !RUN }, () => {
  const saved = { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY }
  let tripId = ""

  before(async () => {
    process.env.VAPID_PUBLIC_KEY = "public"
    process.env.VAPID_PRIVATE_KEY = "private"
    await db.delete(schema.user).where(inArray(schema.user.id, [ana, ben]))
    await db.insert(schema.user).values(
      [ana, ben].map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
        emailVerified: false,
      })),
    )
    await db.insert(schema.pushSubscriptions).values(
      [ana, ben].map((userId) => ({
        userId,
        endpoint: `https://web.push.apple.com/${userId}`,
        p256dh: "p",
        auth: "a",
      })),
    )
    await db.insert(schema.notificationPreferences).values({ userId: ben, muted: ["flights"] })
    const rows = await db
      .insert(schema.trips)
      .values([
        { userId: ana, destination: "Lisbon", startDate: "2031-03-10", endDate: "2031-03-12" },
        {
          userId: ana,
          destination: "Oslo",
          startDate: "2031-03-16",
          endDate: "2031-03-20",
          status: "cancelled" as const,
        },
        { userId: ana, destination: "Rome", startDate: "2031-03-15", endDate: "2031-03-20" },
      ])
      .returning()
    tripId = rows[0]!.id
    await db.insert(schema.tripMembers).values({ tripId, userId: ben, status: "active" })
    const [list] = await db
      .insert(schema.checklists)
      .values({ tripId, name: "Packing" })
      .returning()
    await db.insert(schema.checklistItems).values([
      { checklistId: list!.id, text: "Socks", checked: true },
      { checklistId: list!.id, text: "Plug" },
      { checklistId: list!.id, text: "Coat" },
    ])
    await db.insert(schema.flights).values({
      userId: ana,
      tripId,
      flightNumber: "TP100",
      flightDate: "2031-03-09",
      departureAirport: "SIN",
      arrivalAirport: "LIS",
      scheduledDepartureTime: new Date("2031-03-09T17:10:00Z"),
    })
  })

  after(async () => {
    await db.delete(schema.user).where(inArray(schema.user.id, [ana, ben]))
    for (const [key, value] of [
      ["VAPID_PUBLIC_KEY", saved.pub],
      ["VAPID_PRIVATE_KEY", saved.priv],
    ] as const)
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
  })

  it("leaves out people who muted that kind, and nobody else", async () => {
    const who = async (kind: "flights" | "trips") =>
      (await liveDeps.devices([ana, ben], kind)).map((d) => d.userId).toSorted()
    assert.deepEqual(await who("trips"), [ana, ben])
    assert.deepEqual(await who("flights"), [ana])
    assert.deepEqual(await mutedKinds(ben), ["flights"])
    assert.deepEqual(await mutedKinds(ana), [])
  })

  it("lets a reminder be claimed once", async () => {
    assert.equal(await liveDeps.claim(ana, "k"), true)
    assert.equal(await liveDeps.claim(ana, "k"), false)
    assert.equal(await liveDeps.claim(ben, "k"), true)
  })

  it("finds the trip for its owner and its companion, with what is still open", async () => {
    const expected = [{ id: tripId, title: "Lisbon", startDate: "2031-03-10", openItems: 2 }]
    assert.deepEqual(await upcomingTrips(ana, TODAY), expected)
    assert.deepEqual(await upcomingTrips(ben, TODAY), expected)
  })

  it("dates a flight by the airport's clock", async () => {
    const [flight] = await nearbyFlights(ana, TODAY)
    assert.equal(flight!.date, "2031-03-10")
    assert.equal(flight!.time, "01:10")
  })

  it("tells one person's device from another's", async () => {
    const endpoint = `https://web.push.apple.com/${ana}`
    assert.equal(await ownsDevice(ana, endpoint), true)
    assert.equal(await ownsDevice(ben, endpoint), false)
  })

  it("forgets a device", async () => {
    const [device] = await liveDeps.devices([ben], "trips")
    await liveDeps.remove([device!.id])
    assert.deepEqual(await liveDeps.devices([ben], "trips"), [])
  })
})
