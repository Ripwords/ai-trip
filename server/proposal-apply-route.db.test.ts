/**
 * The apply route against a real Postgres and a real chat row. Opt-in:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/proposal-apply-route.db.test.ts
 */
;(globalThis as { defineCachedFunction?: unknown }).defineCachedFunction = (fn: unknown) => fn
;(globalThis as { createError?: unknown }).createError = (input: { message?: string }) =>
  Object.assign(new Error(input.message ?? ""), input)
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"
import { installNitroGlobals, makeEvent, resetHarness, type Handler } from "./route-test-harness"

const { eq } = await import("drizzle-orm")
const { db } = await import("./db")
const { activities, itineraryDays, tripChatMessages, trips, user } = await import("./db/schema")
installNitroGlobals()
const { default: route } = await import("./api/trips/[id]/proposals/apply.post")
const apply = route as unknown as Handler<{ removed: number }>

const RUN = process.env.STAYS_DB_TEST === "1"
const userId = "apply-db-test-user"
const proposalId = "11111111-1111-4111-8111-111111111111"

describe("applying a card", { skip: !RUN }, () => {
  let tripId = ""
  let dayId = ""
  let messageId = ""
  let ids: string[] = []

  before(async () => {
    await db.delete(user).where(eq(user.id, userId))
    await db.insert(user).values({
      id: userId,
      name: "Apply",
      email: `${userId}@example.test`,
      emailVerified: false,
    })
    const [trip] = await db
      .insert(trips)
      .values({ userId, destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-10" })
      .returning()
    tripId = trip!.id
  })
  after(async () => {
    if (tripId) await db.delete(trips).where(eq(trips.id, tripId))
    await db.delete(user).where(eq(user.id, userId))
  })
  beforeEach(async () => {
    installNitroGlobals()
    resetHarness({ [tripId]: { [userId]: "owner" } })
    await db.delete(tripChatMessages).where(eq(tripChatMessages.tripId, tripId))
    await db.delete(itineraryDays).where(eq(itineraryDays.tripId, tripId))
    const [day] = await db
      .insert(itineraryDays)
      .values({ tripId, date: "2027-01-10", dayNumber: 1 })
      .returning()
    dayId = day!.id
    const rows = await db
      .insert(activities)
      .values(
        ["a", "b", "c"].map((name, sortOrder) => ({
          name,
          sortOrder,
          type: "attraction" as const,
          itineraryDayId: dayId,
        })),
      )
      .returning()
    ids = ["a", "b", "c"].map((name) => rows.find((r) => r.name === name)!.id)
    const [message] = await db
      .insert(tripChatMessages)
      .values({
        tripId,
        userId,
        role: "assistant",
        content: "x",
        toolCallSummary: [],
        proposals: [card()],
        proposalStates: {},
        createdAt: new Date(),
      })
      .returning()
    messageId = message!.id
  })

  const card = () => ({
    id: proposalId,
    kind: "remove-activities" as const,
    dayId,
    summary: "x",
    payload: { activityIds: [ids[0]!, ids[1]!] },
  })
  const send = (keep?: string[]) =>
    apply(
      makeEvent({
        userId,
        params: { id: tripId },
        body: { proposal: card(), chatMessageId: messageId, ...(keep ? { keep } : {}) },
      }),
    )
  const left = async () =>
    (await db.query.activities.findMany({ where: eq(activities.itineraryDayId, dayId) }))
      .map((r) => r.name)
      .sort()

  it("changes only the ticked rows and records which they were", async () => {
    await send([ids[1]!])
    assert.deepEqual(await left(), ["a", "c"])
    const row = await db.query.tripChatMessages.findFirst({
      where: eq(tripChatMessages.id, messageId),
    })
    const states: Record<string, { state: string; kept?: string[] }> = row?.proposalStates ?? {}
    const decision = states[proposalId]
    assert.equal(decision?.state, "applied")
    assert.deepEqual(decision?.kept, [ids[1]])
  })

  it("refuses with nothing ticked", async () => {
    await assert.rejects(send([]), { statusCode: 400 })
    assert.equal((await left()).length, 3)
  })

  it("refuses a card already applied and writes nothing", async () => {
    await send([ids[0]!])
    await assert.rejects(send(), { statusCode: 409, message: "This was already applied." })
    assert.deepEqual(await left(), ["b", "c"])
  })
})
