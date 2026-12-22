/** Undo must never throw away edits made after the change it undoes. */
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
const { dayContentToken } = await import("./day-content")

const TRIP = "11111111-1111-4111-8111-111111111111"
const DAY = "22222222-2222-4222-8222-222222222222"
const day = {
  id: DAY,
  accommodationName: null,
  accommodationPlaceId: null,
  accommodationAddress: null,
  accommodationLat: null,
  accommodationLng: null,
  activities: [],
}

class Reached extends Error {}
const original = { transaction: db.transaction, findFirst: db.query.itineraryDays.findFirst }

function installFakeDb() {
  const findFirst = async () => day
  db.query.itineraryDays.findFirst = findFirst as unknown as typeof original.findFirst
  const tx = {
    query: { itineraryDays: { findFirst } },
    // The first statement of the restore itself: reaching it means the check passed.
    select: () => {
      throw new Reached()
    },
  }
  db.transaction = (async (run: (t: typeof tx) => Promise<unknown>) =>
    run(tx)) as unknown as typeof db.transaction
}

afterAll(() => {
  db.transaction = original.transaction
  db.query.itineraryDays.findFirst = original.findFirst
})

const restore = (await import("../api/trips/[id]/days/[dayId]/restore.post"))
  .default as unknown as Handler<{ success: boolean }>

beforeEach(() => {
  installNitroGlobals()
  installFakeDb()
  resetHarness({ [TRIP]: { "user-owner": "owner" } })
})

const call = (expectedContent?: string) =>
  restore(
    makeEvent({ params: { id: TRIP, dayId: DAY }, body: { activities: [], expectedContent } }),
  )

describe("POST restore", () => {
  it("refuses with 409 and writes nothing when the day changed since", async () => {
    await assertStatus(call("something-else"), 409)
  })

  it("goes ahead when the day is as the change left it", async () => {
    await assert.rejects(call(dayContentToken(day, [])), Reached)
  })

  it("still restores for a client that sends no expectation", async () => {
    await assert.rejects(call(), Reached)
  })
})
