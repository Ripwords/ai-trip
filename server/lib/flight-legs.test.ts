import assert from "node:assert/strict"
import { describe, it } from "bun:test"

import type { FlightLookupResult } from "./flight-api"
import { suggestLeg, pickLeg, type StoredFlight } from "./flight-legs"

function leg(dep: string, arr: string, depUtc: string, arrUtc: string): FlightLookupResult {
  return {
    airline: "AirAsia",
    departureAirport: dep,
    arrivalAirport: arr,
    scheduledDepartureTime: new Date(depUtc),
    actualDepartureTime: null,
    scheduledArrivalTime: new Date(arrUtc),
    actualArrivalTime: null,
    terminal: null,
    gate: null,
    status: "scheduled",
    rawApiResponse: {},
  }
}

// AK179 on 2027-01-04: KIX → TPE → KUL.
const AK179 = [
  leg("KIX", "TPE", "2027-01-04T04:25Z", "2027-01-04T07:45Z"),
  leg("TPE", "KUL", "2027-01-04T09:00Z", "2027-01-04T13:50Z"),
]
const SELF = { flightNumber: "AK179", flightDate: "2027-01-04" }

function stored(overrides: Partial<StoredFlight>): StoredFlight {
  return {
    flightNumber: "XX1",
    flightDate: "2027-01-01",
    departureAirport: null,
    arrivalAirport: null,
    scheduledDepartureTime: null,
    scheduledArrivalTime: null,
    ...overrides,
  }
}

describe("pickLeg", () => {
  it("returns the leg departing from the given airport", () => {
    assert.equal(pickLeg(AK179, "TPE"), AK179[1])
  })

  it("falls back to the first leg when the airport is null or matches none", () => {
    assert.equal(pickLeg(AK179, null), AK179[0])
    assert.equal(pickLeg(AK179, "SIN"), AK179[0])
  })

  it("returns null when there are no legs", () => {
    assert.equal(pickLeg([], "KIX"), null)
  })
})

describe("suggestLeg", () => {
  it("continues from the previous flight's arrival airport", () => {
    const before = stored({
      flightNumber: "JL123",
      flightDate: "2027-01-01",
      departureAirport: "NRT",
      arrivalAirport: "TPE",
      scheduledDepartureTime: new Date("2027-01-01T01:00Z"),
      scheduledArrivalTime: new Date("2027-01-01T04:00Z"),
    })
    assert.equal(suggestLeg(AK179, [before], SELF)?.departureAirport ?? null, "TPE")
    assert.deepEqual(suggestLeg(AK179, [before], SELF)?.basis, {
      flightNumber: "JL123",
      relation: "continues",
    })
  })

  it("matches a connection that lands after the first leg has already left", () => {
    const connecting = stored({
      flightNumber: "CI100",
      flightDate: "2027-01-04",
      departureAirport: "NRT",
      arrivalAirport: "TPE",
      scheduledDepartureTime: new Date("2027-01-04T04:00Z"),
      scheduledArrivalTime: new Date("2027-01-04T07:30Z"),
    })
    assert.equal(suggestLeg(AK179, [connecting], SELF)?.departureAirport ?? null, "TPE")
  })

  it("uses the latest prior flight, not an older one", () => {
    const older = stored({ flightDate: "2026-12-01", arrivalAirport: "TPE" })
    const latest = stored({ flightDate: "2027-01-02", arrivalAirport: "KIX" })
    assert.equal(suggestLeg(AK179, [older, latest], SELF)?.departureAirport ?? null, "KIX")
  })

  it("falls back to the next flight's departure airport", () => {
    const after = stored({
      flightNumber: "BR100",
      flightDate: "2027-01-06",
      departureAirport: "TPE",
      arrivalAirport: "HND",
    })
    assert.equal(suggestLeg(AK179, [after], SELF)?.departureAirport ?? null, "KIX")
    assert.deepEqual(suggestLeg(AK179, [after], SELF)?.basis, {
      flightNumber: "BR100",
      relation: "connects",
    })
  })

  it("returns null when neither neighbour lines up with a leg", () => {
    const before = stored({ flightDate: "2027-01-01", arrivalAirport: "SIN" })
    const after = stored({ flightDate: "2027-01-08", departureAirport: "BKK" })
    assert.equal(suggestLeg(AK179, [before, after], SELF)?.departureAirport ?? null, null)
  })

  it("returns null for a single-leg flight", () => {
    const before = stored({ flightDate: "2027-01-01", arrivalAirport: "KIX" })
    assert.equal(suggestLeg([AK179[0]!], [before], SELF)?.departureAirport ?? null, null)
  })

  it("ignores the flight itself", () => {
    const self = stored({
      ...SELF,
      departureAirport: "TPE",
      arrivalAirport: "KUL",
      scheduledDepartureTime: new Date("2027-01-04T09:00Z"),
      scheduledArrivalTime: new Date("2027-01-04T13:50Z"),
    })
    assert.equal(suggestLeg(AK179, [self], SELF)?.departureAirport ?? null, null)
  })
})
