import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { flightJourneys, flightsOnDay, type JourneyFlight } from "./flight-journeys"

function leg(
  flightNumber: string,
  from: string,
  to: string,
  departureTime: string,
  departureDate: string,
  arrivalDate: string,
): JourneyFlight & { flightNumber: string } {
  return {
    flightNumber,
    flightDate: departureDate,
    departureAirport: from,
    arrivalAirport: to,
    departureTime,
    departureDate,
    arrivalDate,
  }
}

// The Taiwan trip from the bug report, in the page's display order (not chronological).
const KUL_SIN = leg("TR497", "KUL", "SIN", "2026-12-30T14:00:00Z", "2026-12-30", "2026-12-30")
const SIN_TPE = leg("TR866", "SIN", "TPE", "2026-12-30T16:55:00Z", "2026-12-31", "2026-12-31")
const KIX_TPE = leg("AK179", "KIX", "TPE", "2027-01-04T03:25:00Z", "2027-01-04", "2027-01-04")
const taiwan = [KIX_TPE, SIN_TPE, KUL_SIN]

describe("flightJourneys", () => {
  it("joins a connection into one journey and leaves an unrelated flight on its own", () => {
    const journeys = flightJourneys(taiwan)
    assert.deepEqual(
      journeys.map((j) => j.legs.map((l) => l.flightNumber)),
      [["TR497", "TR866"], ["AK179"]],
    )
  })

  it("does not join legs at different airports", () => {
    const a = leg("A1", "CDG", "FCO", "2026-06-01T08:00:00Z", "2026-06-01", "2026-06-01")
    const b = leg("B1", "CIA", "BCN", "2026-06-01T15:00:00Z", "2026-06-01", "2026-06-01")
    assert.equal(flightJourneys([a, b]).length, 2)
  })

  it("does not join legs at the same airport days apart", () => {
    const out = leg("A1", "CDG", "FCO", "2026-06-01T08:00:00Z", "2026-06-01", "2026-06-01")
    const back = leg("A2", "FCO", "CDG", "2026-06-05T08:00:00Z", "2026-06-05", "2026-06-05")
    assert.equal(flightJourneys([out, back]).length, 2)
  })
})

describe("flightsOnDay", () => {
  const journeys = flightJourneys(taiwan)

  it("shows the departure, not the layover landing, on the day the trip starts", () => {
    const day = flightsOnDay(journeys, "2026-12-30")
    assert.equal(day.arrival, null)
    assert.equal(day.departure?.flightNumber, "TR497")
  })

  it("shows the final leg landing on the day after a red-eye connection", () => {
    const day = flightsOnDay(journeys, "2026-12-31")
    assert.equal(day.arrival?.flightNumber, "TR866")
    assert.equal(day.departure, null)
  })

  it("shows nothing on a day with no flights", () => {
    assert.deepEqual(flightsOnDay(journeys, "2027-01-02"), { arrival: null, departure: null })
  })

  it("shows both ends of a hop that departs and lands on the same day mid-trip", () => {
    const day = flightsOnDay(journeys, "2027-01-04")
    assert.equal(day.departure?.flightNumber, "AK179")
    assert.equal(day.arrival?.flightNumber, "AK179")
  })

  it("shows only the departure for a same-day flight home, not its landing at home", () => {
    const hongKong = flightJourneys([
      leg("AK136", "KUL", "HKG", "2026-12-20T05:00:00Z", "2026-12-20", "2026-12-20"),
      leg("AK137", "HKG", "KUL", "2026-12-27T10:35:00Z", "2026-12-27", "2026-12-27"),
    ])
    const day = flightsOnDay(hongKong, "2026-12-27")
    assert.equal(day.departure?.flightNumber, "AK137")
    assert.equal(day.arrival, null)
  })

  it("still shows the landing of a one-way trip's only flight", () => {
    const oneWay = flightJourneys([
      leg("AK136", "KUL", "HKG", "2026-12-20T05:00:00Z", "2026-12-20", "2026-12-20"),
    ])
    assert.equal(flightsOnDay(oneWay, "2026-12-20").arrival?.flightNumber, "AK136")
  })

  it("finds every hop on a multi-city trip, not only the first and last day", () => {
    const europe = flightJourneys([
      leg("A1", "LHR", "CDG", "2026-06-01T08:00:00Z", "2026-06-01", "2026-06-01"),
      leg("A2", "CDG", "FCO", "2026-06-04T08:00:00Z", "2026-06-04", "2026-06-04"),
      leg("A3", "FCO", "BCN", "2026-06-07T08:00:00Z", "2026-06-07", "2026-06-07"),
    ])
    assert.equal(flightsOnDay(europe, "2026-06-04").arrival?.flightNumber, "A2")
    assert.equal(flightsOnDay(europe, "2026-06-07").arrival?.flightNumber, "A3")
  })

  it("falls back to flightDate for rows the flight API never enriched", () => {
    const bare = {
      flightNumber: "Z1",
      flightDate: "2026-06-01",
      departureAirport: "LHR",
      arrivalAirport: "CDG",
      departureTime: null,
    }
    const day = flightsOnDay(flightJourneys([bare]), "2026-06-01")
    assert.equal(day.arrival?.flightNumber, "Z1")
    assert.equal(day.departure?.flightNumber, "Z1")
  })
})
