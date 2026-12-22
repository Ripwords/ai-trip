/**
 * The chat cap against a real Postgres. Opt-in like proposal-cards.db.test.ts,
 * and it only touches its own user:
 *
 *   LOCAL_PG_PROXY=1 DATABASE_URL=<local url> STAYS_DB_TEST=1 bun test server/lib/trip-chat.db.test.ts
 */
process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"
import type { Proposal } from "../../shared/utils/discuss-sse"

const { eq } = await import("drizzle-orm")
const { db } = await import("../db")
const { tripChatMessages, trips, user } = await import("../db/schema")
const { dbChatStore } = await import("./trip-chat")

const RUN = process.env.STAYS_DB_TEST === "1"
const userId = "chat-db-test-user"

describe("the chat cap", { skip: !RUN }, () => {
  let tripId = ""

  before(async () => {
    await db.delete(user).where(eq(user.id, userId))
    await db.insert(user).values({
      id: userId,
      name: "Chat",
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
    await db.delete(user).where(eq(user.id, userId))
  })

  beforeEach(async () => {
    await db.delete(tripChatMessages).where(eq(tripChatMessages.tripId, tripId))
  })

  const draft = (id: string, dayId: string): Proposal => ({
    id,
    dayId,
    kind: "add-activities",
    summary: "",
    draft: true,
    payload: { activities: [] },
  })

  async function say(content: string, minute: number, proposals: Proposal[] = [], state?: string) {
    await db.insert(tripChatMessages).values({
      tripId,
      userId,
      role: "assistant",
      content,
      proposals,
      proposalStates: state ? Object.fromEntries(proposals.map((p) => [p.id, { state }])) : {},
      createdAt: new Date(Date.UTC(2027, 0, 1, 0, minute)),
    })
  }

  const thread = async () =>
    (await dbChatStore.listThread(tripId, userId, 2)).map((row) => row.content)

  it("keeps and still loads a draft that is waiting for an answer", async () => {
    await say("superseded", 0, [draft("a1", "day-a")])
    await say("waiting", 1, [draft("a2", "day-a")])
    await say("added", 2, [draft("b", "day-b")], "applied")
    await say("undone", 3, [draft("c", "day-c")], "pending")
    await say("old talk", 4)
    await say("recent 1", 5)
    await say("recent 2", 6)
    assert.equal(await dbChatStore.pruneThread(tripId, userId, 2), 3)
    const left = await db
      .select({ content: tripChatMessages.content })
      .from(tripChatMessages)
      .where(eq(tripChatMessages.tripId, tripId))
    assert.deepEqual(left.map((r) => r.content).toSorted(), [
      "recent 1",
      "recent 2",
      "undone",
      "waiting",
    ])
    assert.deepEqual(await thread(), ["waiting", "undone", "recent 1", "recent 2"])
  })

  it("lets the older draft go once the newer one for that day was discarded", async () => {
    await say("older", 0, [draft("a1", "day-a")])
    await say("newer", 1, [draft("a2", "day-a")], "dismissed")
    await say("recent 1", 2)
    await say("recent 2", 3)
    await dbChatStore.pruneThread(tripId, userId, 2)
    assert.deepEqual(await thread(), ["recent 1", "recent 2"])
  })
})
