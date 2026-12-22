/**
 * Route-level coverage for `POST /api/flights` and `PATCH /api/flights/:id`.
 *
 * B19: PATCH attached a flight to any `tripId` it was given without checking
 *      the caller could see that trip.
 * B24: adding a flight the user already has hit the
 *      `(user_id, flight_number, flight_date)` unique index and surfaced as a
 *      raw 500 instead of a 409.
 */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { afterAll, beforeEach, describe, it } from "bun:test"
import AK179 from "./__fixtures__/aerodatabox-ak179-multi-leg.json"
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
const { FLIGHT_LOOKUP_SCHEMA_VERSION } = await import("./flight-api")

const FLIGHT_ID = "11111111-1111-4111-8111-111111111111"
const MY_TRIP = "22222222-2222-4222-8222-222222222222"
const SOMEONE_ELSES_TRIP = "33333333-3333-4333-8333-333333333333"
const OWNER = "user-owner"

interface FlightRow {
  id: string
  userId: string
  tripId: string | null
  flightNumber: string
  flightDate: string
}

let flights: FlightRow[] = []
let writes = 0
/** The user's other flights, as the leg inference reads them. */
let history: Record<string, unknown>[] = []
/** What `flight_api_cache` holds for every key; null is a miss. */
let cachedLegs: unknown[] | null = null
let listQuery: { columns?: Record<string, boolean> } | undefined

const original = {
  insert: db.insert,
  update: db.update,
  flightsFindFirst: db.query.flights.findFirst,
  flightsFindMany: db.query.flights.findMany,
  cacheFindFirst: db.query.flightApiCache.findFirst,
}

function installFakeDb(): void {
  // Every lookup in these routes is "this user's flight": by id, or by the
  // (number, date) pair the unique index covers.
  db.query.flights.findFirst = (async () =>
    flights[0] ? { ...flights[0] } : undefined) as unknown as typeof db.query.flights.findFirst
  db.query.flights.findMany = (async (opts: typeof listQuery) => {
    listQuery = opts
    return history
  }) as unknown as typeof db.query.flights.findMany
  db.query.flightApiCache.findFirst = (async () =>
    cachedLegs && {
      response: cachedLegs,
      notFound: false,
      fetchedAt: new Date(),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    }) as unknown as typeof db.query.flightApiCache.findFirst

  db.update = (() => ({
    set: (values: Partial<FlightRow>) => ({
      where: () => ({
        returning: async () => {
          writes++
          const row = flights[0]!
          Object.assign(row, values)
          return [{ ...row }]
        },
      }),
    }),
  })) as unknown as typeof db.update

  // Behaves like Postgres with the unique index: a duplicate either violates it
  // (plain insert) or is skipped (ON CONFLICT DO NOTHING → no row returned).
  db.insert = (() => ({
    values: (values: FlightRow) => {
      const duplicate = flights.some(
        (f) =>
          f.userId === values.userId &&
          f.flightNumber === values.flightNumber &&
          f.flightDate === values.flightDate,
      )
      const insert = (): FlightRow[] => {
        writes++
        const row = { ...values, id: crypto.randomUUID() }
        flights.push(row)
        return [row]
      }
      return {
        returning: async () => {
          if (duplicate) {
            throw Object.assign(new Error("duplicate key value violates unique constraint"), {
              code: "23505",
            })
          }
          return insert()
        },
        onConflictDoNothing: () => ({
          returning: async () => (duplicate ? [] : insert()),
        }),
      }
    },
  })) as unknown as typeof db.insert
}

afterAll(() => {
  db.insert = original.insert
  db.update = original.update
  db.query.flights.findFirst = original.flightsFindFirst
  db.query.flights.findMany = original.flightsFindMany
  db.query.flightApiCache.findFirst = original.cacheFindFirst
})

const patchFlight = (await import("../api/flights/[id].patch")).default as unknown as Handler<
  FlightRow | undefined
>
const createFlight = (await import("../api/flights/index.post")).default as unknown as Handler<
  (FlightRow & { departureAirport: string | null; arrivalAirport: string | null }) | undefined
>
interface ListedFlight {
  flightNumber: string
  departureTimeZone: string | null
  arrivalTimeZone: string | null
}
const listFlights = (await import("../api/flights/index.get")).default as unknown as Handler<
  ListedFlight[]
>
const getFlight = (await import("../api/flights/[id].get")).default as unknown as Handler<
  ListedFlight | undefined
>
const flightLegs = (await import("../api/flights/legs.get")).default as unknown as Handler<{
  legs: { departureAirport: string | null; arrivalTimeLocal: string | null }[]
  suggestedDepartureAirport: string | null
  suggestionBasis: { flightNumber: string; relation: "continues" | "connects" } | null
}>

beforeEach(() => {
  installNitroGlobals()
  installFakeDb()
  resetHarness({ [MY_TRIP]: { [OWNER]: "owner" } })
  delete process.env.AERODATABOX_API_KEY
  writes = 0
  history = []
  cachedLegs = null
  flights = [
    { id: FLIGHT_ID, userId: OWNER, tripId: null, flightNumber: "NH10", flightDate: "2026-11-01" },
  ]
})

describe("PATCH /api/flights/:id (B19)", () => {
  it("refuses to attach a flight to a trip the caller cannot access", async () => {
    await assertStatus(
      patchFlight(makeEvent({ params: { id: FLIGHT_ID }, body: { tripId: SOMEONE_ELSES_TRIP } })),
      404,
    )
    assert.equal(writes, 0)
    assert.equal(flights[0]?.tripId, null)
  })

  it("attaches a flight to a trip the caller is a member of", async () => {
    const updated = await patchFlight(
      makeEvent({ params: { id: FLIGHT_ID }, body: { tripId: MY_TRIP } }),
    )
    assert.equal(updated?.tripId, MY_TRIP)
    assert.deepEqual(harness.accessChecks, [{ tripId: MY_TRIP, userId: OWNER }])
  })

  it("detaches without a trip access check", async () => {
    flights[0]!.tripId = MY_TRIP
    const updated = await patchFlight(
      makeEvent({ params: { id: FLIGHT_ID }, body: { tripId: null } }),
    )
    assert.equal(updated?.tripId, null)
  })
})

describe("POST /api/flights (B24)", () => {
  it("returns 409 when the user already has this flight on this date", async () => {
    await assertStatus(
      createFlight(makeEvent({ body: { flightNumber: "nh 10", flightDate: "2026-11-01" } })),
      409,
      /^You've already added NH10 on Nov 1, 2026\.$/,
    )
    assert.equal(flights.length, 1)
  })

  it("returns 409 when a concurrent add wins the race to the unique index", async () => {
    // The pre-check sees nothing; the row appears before the insert runs.
    db.query.flights.findFirst = (async () =>
      undefined) as unknown as typeof db.query.flights.findFirst
    await assertStatus(
      createFlight(makeEvent({ body: { flightNumber: "NH10", flightDate: "2026-11-01" } })),
      409,
    )
    assert.equal(flights.length, 1)
  })

  it("still adds a new flight", async () => {
    flights = []
    const created = await createFlight(
      makeEvent({ body: { flightNumber: "NH10", flightDate: "2026-11-01" } }),
    )
    assert.equal(created?.flightNumber, "NH10")
    assert.equal(flights.length, 1)
  })
})

describe("multi-leg flight numbers", () => {
  const DATE = "2027-01-04"
  const arrivedInTaipei = {
    flightNumber: "CI100",
    flightDate: "2027-01-02",
    departureAirport: "NRT",
    arrivalAirport: "TPE",
    scheduledDepartureTime: null,
    scheduledArrivalTime: null,
  }

  beforeEach(() => {
    process.env.AERODATABOX_API_KEY = "test-key"
    cachedLegs = AK179
    flights = []
  })

  afterAll(() => {
    delete process.env.AERODATABOX_API_KEY
  })

  it("stores the leg the user names", async () => {
    const created = await createFlight(
      makeEvent({ body: { flightNumber: "AK179", flightDate: DATE, departureAirport: "tpe" } }),
    )
    assert.equal(created?.departureAirport, "TPE")
    assert.equal(created?.arrivalAirport, "KUL")
  })

  it("infers the leg from the flight before it when none is named", async () => {
    history = [arrivedInTaipei]
    const created = await createFlight(
      makeEvent({ body: { flightNumber: "AK179", flightDate: DATE } }),
    )
    assert.equal(created?.departureAirport, "TPE")
  })

  it("falls back to the first leg when nothing lines up", async () => {
    const created = await createFlight(
      makeEvent({ body: { flightNumber: "AK179", flightDate: DATE } }),
    )
    assert.equal(created?.departureAirport, "KIX")
  })

  it("rejects a departure airport no leg leaves from", async () => {
    await assertStatus(
      createFlight(
        makeEvent({ body: { flightNumber: "AK179", flightDate: DATE, departureAirport: "SIN" } }),
      ),
      400,
    )
    assert.equal(flights.length, 0)
  })

  it("lists every leg with a suggestion", async () => {
    history = [arrivedInTaipei]
    const result = await flightLegs(
      makeEvent({ query: { flightNumber: "ak 179", flightDate: DATE } }),
    )
    assert.deepEqual(
      result.legs.map((l) => l.departureAirport),
      ["KIX", "TPE"],
    )
    assert.equal(result.legs[1]?.arrivalTimeLocal, "2027-01-04 21:50+08:00")
    assert.equal(result.suggestedDepartureAirport, "TPE")
    assert.deepEqual(result.suggestionBasis, { flightNumber: "CI100", relation: "continues" })
  })

  it("suggests the first leg when nothing lines up", async () => {
    const result = await flightLegs(
      makeEvent({ query: { flightNumber: "AK179", flightDate: DATE } }),
    )
    assert.equal(result.suggestedDepartureAirport, "KIX")
    assert.equal(result.suggestionBasis, null)
  })

  it("requires sign-in to list legs", async () => {
    await assertStatus(
      flightLegs(makeEvent({ userId: null, query: { flightNumber: "AK179", flightDate: DATE } })),
      401,
    )
  })
})

describe("flight time zones in GET responses", () => {
  const stored = (overrides: Record<string, unknown> = {}) => ({
    id: FLIGHT_ID,
    userId: OWNER,
    tripId: null,
    flightNumber: "AK179",
    flightDate: "2025-01-04",
    departureAirport: "XXX",
    arrivalAirport: "YYY",
    status: "landed",
    scheduledDepartureTime: null,
    actualDepartureTime: null,
    scheduledArrivalTime: null,
    actualArrivalTime: null,
    apiLastFetchedAt: new Date("2025-01-05T00:00:00Z"),
    rawApiResponse: {
      departure: { airport: { timeZone: "Asia/Tokyo" } },
      arrival: { airport: { timeZone: "Asia/Taipei" } },
    },
    ...overrides,
  })

  it("lists flights with each airport's zone and without the raw response", async () => {
    history = [stored()]
    const [listed] = await listFlights(makeEvent({}))

    assert.notEqual(listQuery?.columns?.rawApiResponse, false)
    assert.equal(listed?.departureTimeZone, "Asia/Tokyo")
    assert.equal(listed?.arrivalTimeZone, "Asia/Taipei")
    assert.equal(listed && "rawApiResponse" in listed, false)
  })

  it("falls back to the airport map, then null", async () => {
    history = [stored({ rawApiResponse: null, departureAirport: "KUL", arrivalAirport: "ZZZ" })]
    const [listed] = await listFlights(makeEvent({}))

    assert.equal(listed?.departureTimeZone, "Asia/Kuala_Lumpur")
    assert.equal(listed?.arrivalTimeZone, null)
  })

  it("keeps the zones on a row the list just refreshed", async () => {
    process.env.AERODATABOX_API_KEY = "test-key"
    cachedLegs = AK179
    const due = stored({
      flightDate: "2027-01-04",
      departureAirport: "KIX",
      arrivalAirport: null,
      status: "scheduled",
      rawApiResponse: null,
      apiLastFetchedAt: null,
      scheduledDepartureTime: new Date(Date.now() + 60 * 60 * 1000),
    })
    history = [due]
    flights = [{ ...due } as FlightRow]

    const [listed] = await listFlights(makeEvent({}))

    assert.equal(writes, 1)
    assert.equal(listed?.departureTimeZone, "Asia/Tokyo")
    assert.equal(listed?.arrivalTimeZone, "Asia/Taipei")
    assert.equal(listed && "rawApiResponse" in listed, false)
  })

  it("returns one flight with its zones", async () => {
    flights = [stored() as FlightRow]
    const flight = await getFlight(makeEvent({ params: { id: FLIGHT_ID } }))

    assert.equal(flight?.departureTimeZone, "Asia/Tokyo")
    assert.equal(flight?.arrivalTimeZone, "Asia/Taipei")
    assert.equal(flight && "rawApiResponse" in flight, false)
  })
})
