/**
 * Swap, move and remember against a real Postgres. Opt-in like
 * booking-sync.db.test.ts, and it only touches its own user:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/lib/proposal-cards.db.test.ts
 */
;(globalThis as { defineCachedFunction?: unknown }).defineCachedFunction = (fn: unknown) => fn
;(globalThis as { createError?: unknown }).createError = (input: { message?: string }) =>
  Object.assign(new Error(input.message ?? ""), input)
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"

const { eq, asc } = await import("drizzle-orm")
const { db } = await import("../db")
const { activities, itineraryDays, trips, user } = await import("../db/schema")
const { applyProposal } = await import("./proposals")

const RUN = process.env.STAYS_DB_TEST === "1"
const userId = "cards-db-test-user"

describe("swap, move and remember on a real trip", { skip: !RUN }, () => {
  let tripId = ""
  let dayOne = ""
  let dayTwo = ""
  let ids: Record<string, string> = {}

  before(async () => {
    await db.delete(user).where(eq(user.id, userId))
    await db.insert(user).values({
      id: userId,
      name: "Cards",
      email: `${userId}@example.test`,
      emailVerified: false,
    })
    const [trip] = await db
      .insert(trips)
      .values({ userId, destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-11" })
      .returning()
    tripId = trip!.id
  })
  after(async () => {
    if (tripId) await db.delete(trips).where(eq(trips.id, tripId))
    await db.delete(user).where(eq(user.id, userId))
  })
  beforeEach(async () => {
    await db.delete(itineraryDays).where(eq(itineraryDays.tripId, tripId))
    await db
      .update(trips)
      .set({ preferences: { pace: "relaxed" } })
      .where(eq(trips.id, tripId))
    const days = await db
      .insert(itineraryDays)
      .values([
        { tripId, date: "2027-01-10", dayNumber: 1 },
        { tripId, date: "2027-01-11", dayNumber: 2 },
      ])
      .returning()
    dayOne = days.find((d) => d.dayNumber === 1)!.id
    dayTwo = days.find((d) => d.dayNumber === 2)!.id
    ids = {}
    await addStops(dayOne, [
      ["a", "09:00", false],
      ["b", "12:00", false],
      ["pin", "15:00", true],
    ])
    await addStops(dayTwo, [
      ["x", "10:00", false],
      ["y", "18:00", false],
    ])
  })

  async function addStops(dayId: string, stops: [string, string, boolean][]) {
    const rows = await db
      .insert(activities)
      .values(
        stops.map(([name, suggestedTime, locked], sortOrder) => ({
          name,
          suggestedTime,
          locked,
          sortOrder,
          type: "attraction" as const,
          itineraryDayId: dayId,
        })),
      )
      .returning()
    for (const r of rows) ids[r.name] = r.id
  }

  async function stopsOn(dayId: string) {
    const rows = await db.query.activities.findMany({
      where: eq(activities.itineraryDayId, dayId),
      orderBy: [asc(activities.sortOrder)],
    })
    return rows.map((r) => `${r.name} ${r.suggestedTime}`)
  }

  function applyDraft(name: string, suggestedTime: string, alsoNamed: string[] = [], draft = true) {
    const stops = [name, ...alsoNamed].map((n) => ({
      ...yoyogi(suggestedTime),
      name: n,
      placeId: undefined,
    }))
    return applyProposal(
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind: "add-activities",
        dayId: dayOne,
        summary: "x",
        draft,
        payload: { activities: stops },
      } as unknown as Parameters<typeof applyProposal>[0],
      {
        tripId,
        dayId: dayOne,
        userId,
        transportMode: "driving",
        currencyCode: "USD",
        placeDeps: {
          getPlaceDetails: async () => null,
          searchPlace: async (query: string) => [
            {
              placeId: `id-${stops.find((s) => query.includes(s.name))?.name}`,
              name: stops.find((s) => query.includes(s.name))?.name ?? name,
              address: "Shibuya",
              lat: 35.67,
              lng: 139.69,
              rating: null,
              priceLevel: null,
              openingHours: [],
              photos: [],
              types: ["park"],
            },
          ],
        } as unknown as Parameters<typeof applyProposal>[1]["placeDeps"],
      },
    )
  }

  function apply(kind: string, payload: object, found = true) {
    const place = {
      placeId: "yoyogi",
      name: "Yoyogi Park",
      address: "Shibuya",
      lat: 35.67,
      lng: 139.69,
      rating: 4.5,
      priceLevel: null,
      openingHours: [],
      photos: [],
      types: ["park"],
    }
    return applyProposal(
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind,
        dayId: dayOne,
        summary: "x",
        payload,
      } as unknown as Parameters<typeof applyProposal>[0],
      {
        tripId,
        dayId: dayOne,
        userId,
        transportMode: "driving",
        currencyCode: "USD",
        placeDeps: {
          getPlaceDetails: async () => {
            if (!found) throw new Error("404")
            return place
          },
          searchPlace: async () => (found ? [place] : []),
        } as unknown as Parameters<typeof applyProposal>[1]["placeDeps"],
      },
    )
  }

  const yoyogi = (suggestedTime: string) => ({
    name: "Yoyogi Park",
    type: "park",
    description: "A park",
    suggestedTime,
    estimatedDurationMinutes: 60,
    costEstimate: 0,
    tags: [],
    placeId: "yoyogi",
  })

  it("fits a draft around the stops there now, moving none of them", async () => {
    await applyDraft("Late idea", "12:00")
    const now = await stopsOn(dayOne)
    assert.equal(now.length, 4)
    assert.deepEqual(
      now.filter((s) => !s.startsWith("Late idea")),
      ["a 09:00", "b 12:00", "pin 15:00"],
    )
    const at = now.find((s) => s.startsWith("Late idea"))?.slice(-5) ?? ""
    assert.notEqual(at, "12:00")
    assert.deepEqual(
      now.map((s) => s.slice(-5)),
      now.map((s) => s.slice(-5)).toSorted(),
    )
  })

  it("adds a draft once, however many times it lands", async () => {
    const results = await Promise.allSettled([
      applyDraft("Once", "10:30"),
      applyDraft("Once", "10:30"),
    ])
    assert.equal((await stopsOn(dayOne)).filter((s) => s.startsWith("Once")).length, 1)
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
    await assert.rejects(applyDraft("Once", "10:30"), {
      statusCode: 409,
      message: "Those stops are already on this day.",
    })
  })

  it("says which drafted stops were already there", async () => {
    await db.delete(activities).where(eq(activities.itineraryDayId, dayOne))
    await applyDraft("Once", "10:30")
    const result = await applyDraft("Once", "10:30", ["New one"])
    assert.equal(result.message, "Added 1 stop. Already on this day: Once.")
  })

  it("adds a draft once to an empty day too", async () => {
    await db.delete(activities).where(eq(activities.itineraryDayId, dayOne))
    await Promise.allSettled([applyDraft("Once", "10:30"), applyDraft("Once", "10:30")])
    assert.deepEqual(await stopsOn(dayOne), ["Once 10:30"])
  })

  it("adds a chat card once when two tabs land together", async () => {
    const add = () => applyDraft("Twice", "10:30", [], false)
    await Promise.all([add(), add()])
    assert.deepEqual(await stopsOn(dayOne), ["a 09:00", "Twice 10:30", "b 12:00", "pin 15:00"])
  })

  it("puts the new stop exactly where the old one was", async () => {
    await apply("swap-activity", { activityId: ids.b, activity: yoyogi("12:30") })
    assert.deepEqual(await stopsOn(dayOne), ["a 09:00", "Yoyogi Park 12:30", "pin 15:00"])
  })

  it("removes nothing when the new place is not found", async () => {
    await assert.rejects(
      apply("swap-activity", { activityId: ids.b, activity: yoyogi("12:30") }, false),
      { statusCode: 422 },
    )
    assert.deepEqual(await stopsOn(dayOne), ["a 09:00", "b 12:00", "pin 15:00"])
  })

  it("will not swap a pinned stop or one that has gone", async () => {
    await assert.rejects(
      apply("swap-activity", { activityId: ids.pin, activity: yoyogi("12:30") }),
      { statusCode: 409, message: "pin is pinned. Unpin it to make this change." },
    )
    await assert.rejects(apply("swap-activity", { activityId: ids.x, activity: yoyogi("12:30") }), {
      statusCode: 409,
    })
    assert.equal((await stopsOn(dayOne)).length, 3)
  })

  it("will not swap in a place the day already has", async () => {
    await apply("swap-activity", { activityId: ids.b, activity: yoyogi("12:30") })
    await assert.rejects(apply("swap-activity", { activityId: ids.a, activity: yoyogi("09:00") }), {
      statusCode: 409,
      message: "Yoyogi Park is already on this day.",
    })
    assert.equal((await stopsOn(dayOne)).length, 3)
  })

  it("moves the same stop to its new time on the other day, and says how to put it back", async () => {
    const result = await apply("move-activity", {
      activityId: ids.b,
      toDayId: dayTwo,
      suggestedTime: "14:00",
    })
    assert.deepEqual(result.moved, {
      activityId: ids.b,
      fromDayId: dayOne,
      fromIndex: 1,
      fromTime: "12:00",
      toDayId: dayTwo,
    })
    assert.deepEqual(await stopsOn(dayOne), ["a 09:00", "pin 15:00"])
    assert.deepEqual(await stopsOn(dayTwo), ["x 10:00", "b 14:00", "y 18:00"])
    const row = await db.query.activities.findFirst({ where: eq(activities.id, ids.b!) })
    assert.equal(row?.itineraryDayId, dayTwo)
  })

  it("will not move a pinned stop, onto a full day, or off this trip", async () => {
    const move = (activityId: string, toDayId: string) =>
      apply("move-activity", { activityId, toDayId, suggestedTime: "14:00" })
    await assert.rejects(move(ids.pin!, dayTwo), { statusCode: 409 })
    await assert.rejects(move(ids.b!, "99999999-9999-4999-8999-999999999999"), { statusCode: 409 })
    await addStops(
      dayTwo,
      Array.from({ length: 28 }, (_, i) => [`f${i}`, "20:00", false] as [string, string, boolean]),
    )
    await assert.rejects(move(ids.b!, dayTwo), { statusCode: 400 })
    assert.deepEqual(await stopsOn(dayOne), ["a 09:00", "b 12:00", "pin 15:00"])
  })

  it("adds a need to the line as it is now and keeps the other preferences", async () => {
    await db
      .update(trips)
      .set({ preferences: { pace: "relaxed", mustRespect: "No stairs" } })
      .where(eq(trips.id, tripId))
    await apply("remember", { text: "Vegetarian" })
    const read = async () =>
      (await db.query.trips.findFirst({ where: eq(trips.id, tripId) }))?.preferences
    assert.deepEqual(await read(), { pace: "relaxed", mustRespect: "No stairs; Vegetarian" })
    await assert.rejects(apply("remember", { text: "vegetarian" }), { statusCode: 409 })
    assert.equal((await read())?.mustRespect, "No stairs; Vegetarian")
  })
})
