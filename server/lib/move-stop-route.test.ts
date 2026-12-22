/** Route-level coverage for `POST /api/trips/:id/activities/:activityId/move`. */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import { afterAll, beforeEach, describe, expect, it } from "bun:test"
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
const DAY_1 = "33333333-3333-4333-8333-333333333331"
const DAY_2 = "33333333-3333-4333-8333-333333333332"
const STRANGER_DAY = "33333333-3333-4333-8333-333333333339"
const STOP = "22222222-2222-4222-8222-222222222222"
const EDITOR = "user-editor"
const VIEWER = "user-viewer"

interface Row {
  id: string
  name: string
  itineraryDayId: string
  suggestedTime: string | null
  sortOrder: number
}
let stops: Row[] = []
let updates: Record<string, unknown>[] = []
/** Runs once the day rows are locked, standing in for someone else's earlier commit. */
let beforeLock = () => {}

const days = [
  { id: DAY_1, tripId: TRIP, dayNumber: 1, date: "2027-01-10" },
  { id: DAY_2, tripId: TRIP, dayNumber: 2, date: "2027-01-11" },
]
const original = {
  transaction: db.transaction,
  delete: db.delete,
  stopFindFirst: db.query.activities.findFirst,
  daysFindMany: db.query.itineraryDays.findMany,
  dayFindFirst: db.query.itineraryDays.findFirst,
}

function installFakeDb() {
  db.query.activities.findFirst = (async () => {
    const row = stops.find((s) => s.id === STOP)
    return row && { ...row, day: days.find((d) => d.id === row.itineraryDayId) }
  }) as unknown as typeof db.query.activities.findFirst
  db.query.itineraryDays.findMany = (async () =>
    days) as unknown as typeof db.query.itineraryDays.findMany
  // `computeAndSaveSegments` clears the day and stops there in transit mode.
  db.query.itineraryDays.findFirst = (async () => ({
    trip: { preferences: { transportMode: "transit" } },
  })) as unknown as typeof db.query.itineraryDays.findFirst
  db.delete = (() => ({ where: async () => {} })) as unknown as typeof db.delete
  db.transaction = (async (run: (tx: unknown) => Promise<unknown>) =>
    run({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              for: async () => {
                beforeLock()
                return days
              },
            }),
          }),
        }),
      }),
      query: {
        activities: {
          findMany: async () => stops.toSorted((a, b) => a.sortOrder - b.sortOrder),
        },
      },
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            updates.push(values)
          },
        }),
      }),
    })) as unknown as typeof db.transaction
}

afterAll(() => {
  db.transaction = original.transaction
  db.delete = original.delete
  db.query.activities.findFirst = original.stopFindFirst
  db.query.itineraryDays.findMany = original.daysFindMany
  db.query.itineraryDays.findFirst = original.dayFindFirst
})

const row = (id: string, day: string, sortOrder: number, time: string | null = null): Row => ({
  id,
  name: id === STOP ? "Senso-ji" : id,
  itineraryDayId: day,
  suggestedTime: time,
  sortOrder,
})

const { default: handler } =
  (await import("../api/trips/[id]/activities/[activityId]/move.post")) as unknown as {
    default: Handler<{ fromDayId: string; fromIndex: number; toDayId: string }>
  }

const move = (body: unknown, userId = EDITOR) =>
  handler(makeEvent({ params: { id: TRIP, activityId: STOP }, body, userId }))

beforeEach(() => {
  installNitroGlobals()
  installFakeDb()
  resetHarness({ [TRIP]: { [EDITOR]: "editor", [VIEWER]: "viewer" } })
  updates = []
  beforeLock = () => {}
  stops = [row("a", DAY_1, 0, "09:00"), row(STOP, DAY_1, 1, "10:00"), row("b", DAY_2, 0, "14:00")]
})

describe("move a stop to another day", () => {
  it("slots it in by time and says where it came from, for Undo", async () => {
    expect(await move({ itineraryDayId: DAY_2 })).toEqual({
      fromDayId: DAY_1,
      fromIndex: 1,
      toDayId: DAY_2,
    })
    expect(updates).toEqual([
      { sortOrder: 0 },
      { sortOrder: 0, itineraryDayId: DAY_2 },
      { sortOrder: 1 },
    ])
    expect(harness.log).toHaveLength(1)
  })

  it("reorders within the same day without losing the stop", async () => {
    await move({ itineraryDayId: DAY_1, index: 0 })
    expect(updates).toEqual([{ sortOrder: 0, itineraryDayId: DAY_1 }, { sortOrder: 1 }])
  })

  it("refuses a full day and writes nothing", async () => {
    stops.push(...Array.from({ length: 29 }, (_, i) => row(`x${i}`, DAY_2, i + 1)))
    await assertStatus(move({ itineraryDayId: DAY_2 }), 400)
    expect(updates).toEqual([])
  })

  it("refuses when someone else moved or removed the stop first", async () => {
    beforeLock = () => {
      stops = stops.map((s) => (s.id === STOP ? { ...s, itineraryDayId: DAY_2 } : s))
    }
    await assertStatus(move({ itineraryDayId: DAY_2 }), 409)
    expect(updates).toEqual([])
  })

  it("refuses a day outside the trip, a missing stop and a viewer", async () => {
    await assertStatus(move({ itineraryDayId: STRANGER_DAY }), 404)
    await assertStatus(move({ itineraryDayId: DAY_2 }, VIEWER), 403)
    stops = []
    await assertStatus(move({ itineraryDayId: DAY_2 }), 404)
    expect(updates).toEqual([])
  })
})
