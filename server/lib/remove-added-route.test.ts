/** Route-level coverage for `POST /api/trips/:id/activities/remove-added`. */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { afterAll, beforeEach, describe, it } from "bun:test"
import {
  assertStatus,
  harness,
  installNitroGlobals,
  makeEvent,
  resetHarness,
  type Handler,
} from "../route-test-harness"

installNitroGlobals()
const { db } = await import("../db")

const TRIP = "11111111-1111-4111-8111-111111111111"
const DAY = "22222222-2222-4222-8222-222222222222"
const MINE = "33333333-3333-4333-8333-333333333333"
const FOREIGN = "44444444-4444-4444-8444-444444444444"

/** Activity id → trip that owns it. */
let owners: Map<string, string>
let deletes: number

const original = {
  days: db.query.itineraryDays.findMany,
  day: db.query.itineraryDays.findFirst,
  activities: db.query.activities.findMany,
  delete: db.delete,
}

afterAll(() => {
  db.query.itineraryDays.findMany = original.days
  db.query.itineraryDays.findFirst = original.day
  db.query.activities.findMany = original.activities
  db.delete = original.delete
})

const removeAdded = (await import("../api/trips/[id]/activities/remove-added.post"))
  .default as unknown as Handler<{ removed: number }>

beforeEach(() => {
  installNitroGlobals()
  resetHarness({ [TRIP]: { editor: "editor", viewer: "viewer" } })
  owners = new Map([
    [MINE, TRIP],
    [FOREIGN, "another trip"],
  ])
  deletes = 0
  db.query.itineraryDays.findMany = (async () => [
    { id: DAY, activities: [...owners].filter(([, t]) => t === TRIP).map(([id]) => ({ id })) },
  ]) as unknown as typeof db.query.itineraryDays.findMany
  db.query.itineraryDays.findFirst = (async () => ({
    trip: { preferences: null },
  })) as unknown as typeof db.query.itineraryDays.findFirst
  db.query.activities.findMany = (async () => []) as unknown as typeof db.query.activities.findMany
  db.delete = (() => ({
    where: () => {
      const run = async () => {
        deletes++
        const mine = [...owners].filter(([, t]) => t === TRIP).map(([id]) => id)
        for (const id of mine) owners.delete(id)
        return mine.map((id) => ({ id, dayId: DAY }))
      }
      const p = run()
      return Object.assign(p, { returning: () => p })
    },
  })) as unknown as typeof db.delete
})

const call = (userId: string, activityIds: string[]) =>
  removeAdded(makeEvent({ userId, params: { id: TRIP }, body: { activityIds } }))

describe("POST remove-added", () => {
  it("refuses a viewer", async () => {
    await assertStatus(call("viewer", [MINE]), 403)
    assert.equal(deletes, 0)
  })

  it("never deletes another trip's stop", async () => {
    assert.deepEqual(await call("editor", [FOREIGN]), { removed: 0 })
    assert.equal(deletes, 0)
    assert.ok(owners.has(FOREIGN))
  })

  it("removes this trip's stops, ignores unknown ids, and logs once", async () => {
    assert.deepEqual(await call("editor", [MINE, FOREIGN]), { removed: 1 })
    assert.equal(harness.log.length, 1)
  })

  it("can be repeated safely", async () => {
    await call("editor", [MINE])
    deletes = 0
    harness.log = []
    assert.deepEqual(await call("editor", [MINE]), { removed: 0 })
    assert.equal(harness.log.length, 0)
  })
})
