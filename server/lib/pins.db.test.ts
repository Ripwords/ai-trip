/**
 * Pins against a real Postgres: what reaching for the AI does to a pinned stop's
 * time. Opt-in like booking-sync.db.test.ts, and it only touches its own user:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/lib/pins.db.test.ts
 */
;(globalThis as { defineCachedFunction?: unknown }).defineCachedFunction = (fn: unknown) => fn
;(globalThis as { createError?: unknown }).createError = (input: { message?: string }) =>
  Object.assign(new Error(input.message ?? ""), input)
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

const { eq, asc } = await import("drizzle-orm")
const { db } = await import("../db")
const { activities, itineraryDays, trips, user } = await import("../db/schema")
const { applyProposal } = await import("./proposals")

const RUN = process.env.STAYS_DB_TEST === "1"
const userId = "pins-db-test-user"

describe("a pinned stop in a real day", { skip: !RUN }, () => {
  let tripId = ""

  before(async () => {
    await db.delete(user).where(eq(user.id, userId))
    await db.insert(user).values({
      id: userId,
      name: "Pins",
      email: `${userId}@example.test`,
      emailVerified: false,
    })
    const [trip] = await db
      .insert(trips)
      .values({
        userId,
        destination: "Tokyo",
        startDate: "2027-01-10",
        endDate: "2027-01-10",
      })
      .returning()
    tripId = trip!.id
  })
  after(async () => {
    if (tripId) await db.delete(trips).where(eq(trips.id, tripId))
    await db.delete(user).where(eq(user.id, userId))
  })

  async function apply(payload: (ids: Record<string, string>) => object, kind: string) {
    await db.delete(itineraryDays).where(eq(itineraryDays.tripId, tripId))
    const [day] = await db
      .insert(itineraryDays)
      .values({ tripId, date: "2027-01-10", dayNumber: 1 })
      .returning()
    const rows = await db
      .insert(activities)
      .values(
        [
          { name: "a", suggestedTime: "16:00", locked: false },
          { name: "pin", suggestedTime: "10:30", locked: true },
          { name: "b", suggestedTime: "16:00", locked: false },
        ].map((stop, sortOrder) => ({
          ...stop,
          sortOrder,
          type: "attraction" as const,
          estimatedDurationMinutes: 60,
          itineraryDayId: day!.id,
        })),
      )
      .returning()
    const ids = Object.fromEntries(rows.map((r) => [r.name, r.id]))
    await applyProposal(
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind,
        dayId: day!.id,
        summary: "x",
        payload: payload(ids),
      } as Parameters<typeof applyProposal>[0],
      { tripId, dayId: day!.id, userId, transportMode: "driving", currencyCode: "USD" },
    )
    const saved = await db.query.activities.findMany({
      where: eq(activities.itineraryDayId, day!.id),
      orderBy: [asc(activities.sortOrder)],
    })
    return saved.map((s) => [s.name, s.suggestedTime])
  }

  it("keeps its time when the day is optimized", async () => {
    assert.deepEqual(await apply(() => ({}), "optimize-route"), [
      ["a", "09:00"],
      ["pin", "10:30"],
      ["b", "11:45"],
    ])
  })

  it("keeps its time when the AI sends an order with times", async () => {
    const saved = await apply(
      (ids) => ({
        orderedActivityIds: [ids.b, ids.pin, ids.a],
        orderedActivities: [
          { id: ids.b, suggestedTime: "09:00" },
          { id: ids.pin, suggestedTime: "12:00" },
          { id: ids.a, suggestedTime: "14:00" },
        ],
      }),
      "optimize-route",
    )
    assert.deepEqual(saved, [
      ["b", "09:00"],
      ["pin", "10:30"],
      ["a", "14:00"],
    ])
  })
})
