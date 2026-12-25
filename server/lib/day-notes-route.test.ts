/** Route-level coverage for `GET /api/trips/:id/day-notes`. */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { afterAll, beforeEach, describe, it } from "bun:test"
import type { TripDayNote } from "#shared/utils/day-notes"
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

const original = db.query.trips.findFirst
afterAll(() => {
  db.query.trips.findFirst = original
})

const dayNotes = (await import("../api/trips/[id]/day-notes.get")).default as unknown as Handler<
  TripDayNote[]
>

let found: object | undefined

beforeEach(() => {
  installNitroGlobals()
  resetHarness({ [TRIP]: { editor: "editor", viewer: "viewer" } })
  // No coordinates, so the trip's own country is used and nothing is looked up.
  found = {
    id: TRIP,
    countryCode: "JP",
    days: [
      {
        id: "d1",
        dayNumber: 1,
        date: "2027-05-03",
        accommodationName: null,
        accommodationLat: null,
        accommodationLng: null,
        activities: [],
      },
    ],
  }
  db.query.trips.findFirst = (async () => found) as unknown as typeof db.query.trips.findFirst
})

const call = (userId: string) => dayNotes(makeEvent({ userId, params: { id: TRIP } }))

describe("day notes", () => {
  it("lets a viewer read the trip's holidays", async () => {
    const [note] = await call("viewer")
    assert.equal(note?.dayId, "d1")
    assert.equal(note?.holidays[0]?.name, "Constitution Day")
  })

  it("hides the trip from people outside it", async () => {
    await assertStatus(call("stranger"), 404)
  })

  it("answers 404 for a trip that is gone", async () => {
    found = undefined
    await assertStatus(call("viewer"), 404)
  })
})
