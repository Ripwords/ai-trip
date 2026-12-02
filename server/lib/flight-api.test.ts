import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import {
  lookupFlightLegs,
  deriveFlightFields,
  flightTimeZones,
  FLIGHT_LOOKUP_SCHEMA_VERSION,
} from "./flight-api"
import { clearRateLimitState, makeMemoryStore } from "./flight-api-cache"
import AK179 from "./__fixtures__/aerodatabox-ak179-multi-leg.json"

const originalKey = process.env.AERODATABOX_API_KEY

beforeEach(() => {
  process.env.AERODATABOX_API_KEY = "test-key"
  clearRateLimitState()
})

afterEach(() => {
  if (originalKey === undefined) delete process.env.AERODATABOX_API_KEY
  else process.env.AERODATABOX_API_KEY = originalKey
})

const FUTURE_DATE = "2099-05-26"

const SAMPLE_RESPONSE = [
  {
    airline: { name: "EVA Air" },
    flight: { number: "BR228", iataNumber: "BR228" },
    departure: {
      airport: { iata: "KUL", name: "Kuala Lumpur Intl" },
      scheduledTime: { utc: "2099-05-26T12:25Z", local: "2099-05-26 20:25+08:00" },
      terminal: "1",
      gate: "C34",
    },
    arrival: {
      airport: { iata: "TPE", name: "Taipei Taoyuan" },
      scheduledTime: { utc: "2099-05-26T16:25Z", local: "2099-05-27 00:25+08:00" },
    },
    status: "scheduled",
  },
]

interface FetchCall {
  url: string
}

function makeFetch(responses: Array<{ ok: boolean; status?: number; body?: unknown }>) {
  const calls: FetchCall[] = []
  let i = 0
  const impl = (async (url: string) => {
    calls.push({ url })
    const r = responses[i++] ?? responses[responses.length - 1]!
    if (!r.ok) {
      const err = new Error(`HTTP ${r.status}`) as Error & { statusCode?: number }
      err.statusCode = r.status
      throw err
    }
    return r.body
  }) as unknown as typeof $fetch
  return { impl, calls }
}

describe("lookupFlightLegs cache integration", () => {
  it("fetches once, then serves from cache for repeat callers within TTL", async () => {
    const store = makeMemoryStore()
    const { impl, calls } = makeFetch([{ ok: true, body: SAMPLE_RESPONSE }])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const a = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })
    const b = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })

    expect(calls).toHaveLength(1)
    expect(a[0]?.airline).toBe("EVA Air")
    expect(b[0]?.airline).toBe("EVA Air")
  })

  it("coalesces concurrent requests for the same key into one API call", async () => {
    const store = makeMemoryStore()
    const { impl, calls } = makeFetch([{ ok: true, body: SAMPLE_RESPONSE }])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const results = await Promise.all([
      lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now }),
      lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now }),
      lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now }),
    ])

    expect(calls).toHaveLength(1)
    expect(results.every((r) => r[0]?.airline === "EVA Air")).toBe(true)
  })

  it("caches 404 responses so repeat lookups don't hit the API again", async () => {
    const store = makeMemoryStore()
    const { impl, calls } = makeFetch([{ ok: false, status: 404 }])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const a = await lookupFlightLegs("BR000", FUTURE_DATE, { store, fetchImpl: impl, now })
    const b = await lookupFlightLegs("BR000", FUTURE_DATE, { store, fetchImpl: impl, now })

    expect(calls).toHaveLength(1)
    expect(a).toEqual([])
    expect(b).toEqual([])
  })

  it("on 429, suppresses subsequent calls for the cooldown window", async () => {
    const store = makeMemoryStore()
    const { impl, calls } = makeFetch([
      { ok: false, status: 429 },
      { ok: true, body: SAMPLE_RESPONSE },
    ])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const first = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })
    expect(first).toEqual([])
    expect(calls).toHaveLength(1)

    // Different flight, same cooldown window — must not hit the API.
    const second = await lookupFlightLegs("BR999", FUTURE_DATE, { store, fetchImpl: impl, now })
    expect(second).toEqual([])
    expect(calls).toHaveLength(1)
  })

  it("on 429, serves stale cached data when present rather than null", async () => {
    const store = makeMemoryStore()
    const past = new Date("2099-05-26T08:00:00Z")
    // Seed a cache entry that's older than the active-window TTL (5 min).
    await store.set("BR228", FUTURE_DATE, {
      response: SAMPLE_RESPONSE,
      notFound: false,
      fetchedAt: past,
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    const { impl, calls } = makeFetch([{ ok: false, status: 429 }])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const first = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })
    // First call: cache is stale, falls through to API, gets 429, returns stale data.
    expect(first[0]?.airline).toBe("EVA Air")
    expect(calls).toHaveLength(1)
  })

  it("refetches a past flight whose cached response predates its landing", async () => {
    const store = makeMemoryStore()
    await store.set("BR228", FUTURE_DATE, {
      response: SAMPLE_RESPONSE,
      notFound: false,
      fetchedAt: new Date("2099-05-20T00:00:00Z"),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    const flown = [{ ...SAMPLE_RESPONSE[0]!, status: "Arrived" }]
    const { impl, calls } = makeFetch([{ ok: true, body: flown }])
    const now = () => new Date("2099-06-10T00:00:00Z")

    const a = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })
    const b = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })

    // One refetch, then the post-landing answer is final.
    expect(calls).toHaveLength(1)
    expect(a[0]?.status).toBe(b[0]?.status)
    expect((await store.get("BR228", FUTURE_DATE))?.response).toMatchObject([{ status: "Arrived" }])
  })

  it("keeps the last good answer for a past flight the API no longer knows", async () => {
    const store = makeMemoryStore()
    await store.set("BR228", FUTURE_DATE, {
      response: SAMPLE_RESPONSE,
      notFound: false,
      fetchedAt: new Date("2099-05-20T00:00:00Z"),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    const { impl, calls } = makeFetch([{ ok: false, status: 404 }])
    const now = () => new Date("2099-06-10T00:00:00Z")

    const a = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })
    const b = await lookupFlightLegs("BR228", FUTURE_DATE, { store, fetchImpl: impl, now })

    expect(a[0]?.airline).toBe("EVA Air")
    expect(b[0]?.airline).toBe("EVA Air")
    // Asked once; the API cannot improve on what we have, so stop asking.
    expect(calls).toHaveLength(1)
  })

  it("bypassCache forces a refetch even when cache is fresh", async () => {
    const store = makeMemoryStore()
    await store.set("BR228", FUTURE_DATE, {
      response: SAMPLE_RESPONSE,
      notFound: false,
      fetchedAt: new Date("2099-05-26T10:58:00Z"),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    const updated = [
      { ...SAMPLE_RESPONSE[0]!, departure: { ...SAMPLE_RESPONSE[0]!.departure, gate: "C99" } },
    ]
    const { impl, calls } = makeFetch([{ ok: true, body: updated }])
    const now = () => new Date("2099-05-26T11:00:00Z")

    const result = await lookupFlightLegs("BR228", FUTURE_DATE, {
      store,
      fetchImpl: impl,
      now,
      bypassCache: true,
    })

    expect(calls).toHaveLength(1)
    expect(result[0]?.gate).toBe("C99")
  })
})

describe("multi-leg flight numbers", () => {
  const DATE = "2027-01-04"
  const now = () => new Date("2026-12-02T00:00:00Z")

  it("returns one result per leg, in API order, and caches the whole array", async () => {
    const store = makeMemoryStore()
    const { impl, calls } = makeFetch([{ ok: true, body: AK179 }])

    const legs = await lookupFlightLegs("AK179", DATE, { store, fetchImpl: impl, now })
    const again = await lookupFlightLegs("AK179", DATE, { store, fetchImpl: impl, now })

    expect(legs.map((l) => `${l.departureAirport}-${l.arrivalAirport}`)).toEqual([
      "KIX-TPE",
      "TPE-KUL",
    ])
    expect(legs[1]?.rawApiResponse).toEqual(AK179[1] as Record<string, unknown>)
    expect(again.map((l) => l.departureAirport)).toEqual(["KIX", "TPE"])
    expect(calls).toHaveLength(1)
    const cached = await store.get("AK179", DATE)
    expect(cached?.response).toEqual(AK179)
    expect(cached?.lookupSchemaVersion).toBe(FLIGHT_LOOKUP_SCHEMA_VERSION)
  })

  it("treats a non-array response as an API error and serves the stale cache", async () => {
    const store = makeMemoryStore()
    await store.set("AK179", DATE, {
      response: AK179 as Record<string, unknown>[],
      notFound: false,
      fetchedAt: new Date("2026-11-01T00:00:00Z"),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    })
    const { impl } = makeFetch([{ ok: true, body: { message: "unexpected" } }])

    const legs = await lookupFlightLegs("AK179", DATE, { store, fetchImpl: impl, now })

    expect(legs.map((l) => l.departureAirport)).toEqual(["KIX", "TPE"])
    expect((await store.get("AK179", DATE))?.notFound).toBe(false)
  })

  it("reads a pre-v2 cache entry holding a single leg object as one leg", async () => {
    const store = makeMemoryStore()
    await store.set("BR228", FUTURE_DATE, {
      response: SAMPLE_RESPONSE[0] as Record<string, unknown>,
      notFound: false,
      fetchedAt: new Date("2099-05-26T08:00:00Z"),
      lookupSchemaVersion: 1,
    })
    const { impl } = makeFetch([{ ok: false, status: 503 }])

    const legs = await lookupFlightLegs("BR228", FUTURE_DATE, {
      store,
      fetchImpl: impl,
      now: () => new Date("2099-05-26T11:00:00Z"),
    })

    expect(legs).toHaveLength(1)
    expect(legs[0]?.departureAirport).toBe("KUL")
  })

  it("refetches a fresh entry cached before every leg was kept", async () => {
    const store = makeMemoryStore()
    await store.set("AK179", DATE, {
      response: AK179[0] as Record<string, unknown>,
      notFound: false,
      fetchedAt: now(),
      lookupSchemaVersion: 1,
    })
    const { impl, calls } = makeFetch([{ ok: true, body: AK179 }])

    const legs = await lookupFlightLegs("AK179", DATE, { store, fetchImpl: impl, now })

    expect(calls).toHaveLength(1)
    expect(legs).toHaveLength(2)
  })
})

describe("status normalisation at ingest", () => {
  it("stores the app's canonical status, not the provider's spelling", async () => {
    for (const [raw, canonical] of [
      ["Canceled", "cancelled"],
      ["Arrived", "landed"],
    ] as const) {
      const store = makeMemoryStore()
      const { impl } = makeFetch([{ ok: true, body: [{ ...SAMPLE_RESPONSE[0]!, status: raw }] }])
      const now = () => new Date("2099-05-26T11:00:00Z")
      const result = await lookupFlightLegs(`X${raw}`, FUTURE_DATE, { store, fetchImpl: impl, now })
      expect(result[0]?.status).toBe(canonical)
    }
  })
})

describe("deriveFlightFields", () => {
  it("exposes full local departure/arrival times alongside local dates", () => {
    const derived = deriveFlightFields(SAMPLE_RESPONSE[0])

    expect(derived.departureDate).toBe("2099-05-26")
    expect(derived.arrivalDate).toBe("2099-05-27")
    expect(derived.departureTimeLocal).toBe("2099-05-26 20:25+08:00")
    expect(derived.arrivalTimeLocal).toBe("2099-05-27 00:25+08:00")
  })

  it("returns nulls when the raw response is missing", () => {
    const derived = deriveFlightFields(null)

    expect(derived.departureTimeLocal).toBeNull()
    expect(derived.arrivalTimeLocal).toBeNull()
  })
})

describe("flightTimeZones", () => {
  const raw = {
    departure: { airport: { iata: "KIX", timeZone: "Asia/Tokyo" } },
    arrival: { airport: { iata: "TPE", timeZone: "Asia/Taipei" } },
  }

  it("takes each end's zone from the stored API response", () => {
    expect(flightTimeZones(raw, "XXX", "YYY")).toEqual({
      departureTimeZone: "Asia/Tokyo",
      arrivalTimeZone: "Asia/Taipei",
    })
  })

  it("falls back to the airport map when the response has no zone", () => {
    expect(flightTimeZones(null, "kix", "TPE")).toEqual({
      departureTimeZone: "Asia/Tokyo",
      arrivalTimeZone: "Asia/Taipei",
    })
    expect(
      flightTimeZones(
        { departure: raw.departure, arrival: { airport: { iata: "KUL" } } },
        "KIX",
        "KUL",
      ),
    ).toEqual({ departureTimeZone: "Asia/Tokyo", arrivalTimeZone: "Asia/Kuala_Lumpur" })
  })

  it("is null for an end with no zone anywhere", () => {
    expect(flightTimeZones(null, "XXX", null)).toEqual({
      departureTimeZone: null,
      arrivalTimeZone: null,
    })
  })
})

describe("scheduled vs actual times from the API", () => {
  const lookupWith = async (departure: unknown, arrival: unknown) => {
    const { impl } = makeFetch([
      {
        ok: true,
        body: [
          {
            airline: { name: "EVA Air" },
            departure: { airport: { iata: "KUL" }, ...(departure as object) },
            arrival: { airport: { iata: "TPE" }, ...(arrival as object) },
            status: "scheduled",
          },
        ],
      },
    ])
    return lookupFlightLegs("BR228", FUTURE_DATE, {
      store: makeMemoryStore(),
      fetchImpl: impl,
      now: () => new Date("2099-05-26T11:00:00Z"),
    })
  }

  it("maps scheduledTime.utc onto the scheduled fields", async () => {
    const result = await lookupWith(
      { scheduledTime: { utc: "2099-05-26T12:25Z" } },
      { scheduledTime: { utc: "2099-05-26T16:25Z" } },
    )

    expect(result[0]?.scheduledDepartureTime?.toISOString()).toBe(
      new Date("2099-05-26T12:25Z").toISOString(),
    )
    expect(result[0]?.scheduledArrivalTime?.toISOString()).toBe(
      new Date("2099-05-26T16:25Z").toISOString(),
    )
  })

  it("takes revisedTime.utc as the actual, leaving the scheduled fields alone", async () => {
    const result = await lookupWith(
      {
        scheduledTime: { utc: "2099-05-26T12:25Z" },
        revisedTime: { utc: "2099-05-26T14:38Z" },
      },
      {
        scheduledTime: { utc: "2099-05-26T16:25Z" },
        revisedTime: { utc: "2099-05-26T18:15Z" },
      },
    )

    expect(result[0]?.scheduledDepartureTime?.toISOString()).toBe(
      new Date("2099-05-26T12:25Z").toISOString(),
    )
    expect(result[0]?.actualDepartureTime?.toISOString()).toBe(
      new Date("2099-05-26T14:38Z").toISOString(),
    )
    expect(result[0]?.actualArrivalTime?.toISOString()).toBe(
      new Date("2099-05-26T18:15Z").toISOString(),
    )
  })

  it("falls back to runwayTime.utc for the actual when revisedTime is absent", async () => {
    const result = await lookupWith(
      {
        scheduledTime: { utc: "2099-05-26T12:25Z" },
        runwayTime: { utc: "2099-05-26T12:41Z" },
      },
      {
        scheduledTime: { utc: "2099-05-26T16:25Z" },
        runwayTime: { utc: "2099-05-26T16:30Z" },
      },
    )

    expect(result[0]?.actualDepartureTime?.toISOString()).toBe(
      new Date("2099-05-26T12:41Z").toISOString(),
    )
    expect(result[0]?.actualArrivalTime?.toISOString()).toBe(
      new Date("2099-05-26T16:30Z").toISOString(),
    )
  })

  it("prefers revisedTime over runwayTime when the API reports both", async () => {
    const result = await lookupWith(
      {
        scheduledTime: { utc: "2099-05-26T12:25Z" },
        revisedTime: { utc: "2099-05-26T14:38Z" },
        runwayTime: { utc: "2099-05-26T14:55Z" },
      },
      { scheduledTime: { utc: "2099-05-26T16:25Z" } },
    )

    expect(result[0]?.actualDepartureTime?.toISOString()).toBe(
      new Date("2099-05-26T14:38Z").toISOString(),
    )
  })

  it("does not treat predictedTime as an actual", async () => {
    const result = await lookupWith(
      {
        scheduledTime: { utc: "2099-05-26T12:25Z" },
        predictedTime: { utc: "2099-05-26T13:10Z" },
      },
      {
        scheduledTime: { utc: "2099-05-26T16:25Z" },
        predictedTime: { utc: "2099-05-26T17:05Z" },
      },
    )

    expect(result[0]?.actualDepartureTime).toBeNull()
    expect(result[0]?.actualArrivalTime).toBeNull()
  })

  it("leaves the actual fields null when neither revisedTime nor runwayTime is present", async () => {
    const result = await lookupWith(
      { scheduledTime: { utc: "2099-05-26T12:25Z" } },
      { scheduledTime: { utc: "2099-05-26T16:25Z" } },
    )

    expect(result[0]?.actualDepartureTime).toBeNull()
    expect(result[0]?.actualArrivalTime).toBeNull()
  })
})
