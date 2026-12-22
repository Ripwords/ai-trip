/** Route-level coverage for `GET /api/trips/:id/activities/removal-impact`. */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { afterAll, beforeEach, describe, it } from "bun:test"
import {
  assertStatus,
  installNitroGlobals,
  makeEvent,
  resetHarness,
  type Handler,
} from "../route-test-harness"

installNitroGlobals()
const { db } = await import("../db")

const TRIP = "11111111-1111-4111-8111-111111111111"
const MINE = "33333333-3333-4333-8333-333333333333"
const FOREIGN = "44444444-4444-4444-8444-444444444444"

const original = {
  days: db.query.itineraryDays.findMany,
  count: db.$count,
}
afterAll(() => {
  db.query.itineraryDays.findMany = original.days
  db.$count = original.count
})

const impact = (await import("../api/trips/[id]/activities/removal-impact.get"))
  .default as unknown as Handler<{ comments: number; votes: number; expenses: number }>

let counted: number

beforeEach(() => {
  installNitroGlobals()
  resetHarness({ [TRIP]: { editor: "editor", viewer: "viewer" } })
  counted = 0
  db.query.itineraryDays.findMany = (async () => [
    { id: "day", activities: [{ id: MINE }] },
  ]) as unknown as typeof db.query.itineraryDays.findMany
  db.$count = (async () => ++counted) as unknown as typeof db.$count
})

const call = (userId: string, ids: string) =>
  impact(makeEvent({ userId, params: { id: TRIP }, query: { ids } }))

describe("removal impact", () => {
  it("counts comments, votes and linked expenses", async () => {
    assert.deepEqual(await call("editor", MINE), { comments: 1, votes: 2, expenses: 3 })
  })
  it("reveals nothing about another trip's stops", async () => {
    assert.deepEqual(await call("editor", FOREIGN), { comments: 0, votes: 0, expenses: 0 })
    assert.equal(counted, 0)
  })
  it("refuses viewers and malformed ids", async () => {
    await assertStatus(call("viewer", MINE), 403)
    await assert.rejects(call("editor", "nope"))
  })
})
