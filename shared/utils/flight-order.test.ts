import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  compareFlightsByDeparture,
  departureInstant,
  findNextFlight,
  isUpcomingFlight,
} from "./flight-order"

/**
 * KUL -> DXB -> LHR -> KEF out, KEF -> CDG -> DXB -> KUL back. Every connection
 * that follows a red-eye boards after local midnight, so `flightDate` (the
 * itinerary label the row was created with) names the day before the leg
 * actually departs.
 */
const itinerary = [
  { flightNumber: "EK345", flightDate: "2025-09-13", departureTime: "2025-09-13T18:13:00Z" },
  { flightNumber: "EK3", flightDate: "2025-09-13", departureTime: "2025-09-13T22:27:00Z" },
  { flightNumber: "EK3391", flightDate: "2025-09-13", departureTime: "2025-09-14T05:24:00Z" },
  { flightNumber: "EK3322", flightDate: "2025-09-23", departureTime: "2025-09-23T18:25:00Z" },
  { flightNumber: "EK76", flightDate: "2025-09-23", departureTime: "2025-09-24T07:53:00Z" },
  { flightNumber: "EK342", flightDate: "2025-09-24", departureTime: "2025-09-24T18:56:00Z" },
]

const numbers = (rows: { flightNumber: string }[]) => rows.map((r) => r.flightNumber)

describe("compareFlightsByDeparture", () => {
  it("orders a timezone-crossing itinerary by when each leg actually departs", () => {
    const shuffled = itinerary.toReversed()
    assert.deepEqual(numbers(shuffled.toSorted(compareFlightsByDeparture)), [
      "EK345",
      "EK3",
      "EK3391",
      "EK3322",
      "EK76",
      "EK342",
    ])
  })

  it("reversed, puts the most recent leg first", () => {
    const descending = itinerary.toSorted((a, b) => -compareFlightsByDeparture(a, b))
    assert.deepEqual(numbers(descending), ["EK342", "EK76", "EK3322", "EK3391", "EK3", "EK345"])
  })

  it("keeps a leg ahead of one that shares its flightDate but departs later", () => {
    const ek3391 = itinerary[2]!
    const ek3322 = itinerary[3]!
    assert.ok(compareFlightsByDeparture(ek3391, ek3322) < 0)
  })

  it("falls back to the flightDate label when the row was never given a time", () => {
    const rows = [
      { flightNumber: "B", flightDate: "2025-09-14", departureTime: null },
      { flightNumber: "A", flightDate: "2025-09-13", departureTime: null },
    ]
    assert.deepEqual(numbers(rows.toSorted(compareFlightsByDeparture)), ["A", "B"])
  })

  it("sorts an untimed row against timed rows on the same day, not to the end of the list", () => {
    const rows = [
      { flightNumber: "EK342", flightDate: "2025-09-24", departureTime: "2025-09-24T18:56:00Z" },
      { flightNumber: "UNTIMED", flightDate: "2025-09-13", departureTime: null },
      { flightNumber: "EK345", flightDate: "2025-09-13", departureTime: "2025-09-13T18:13:00Z" },
    ]
    assert.deepEqual(numbers(rows.toSorted(compareFlightsByDeparture)), [
      "UNTIMED",
      "EK345",
      "EK342",
    ])
  })

  it("is stable for rows that share a departure instant", () => {
    const rows = [
      { flightNumber: "SECOND", flightDate: "2025-09-13", departureTime: "2025-09-13T18:13:00Z" },
      { flightNumber: "FIRST", flightDate: "2025-09-13", departureTime: "2025-09-13T18:13:00Z" },
    ]
    assert.deepEqual(numbers(rows.toSorted(compareFlightsByDeparture)), ["SECOND", "FIRST"])
  })
})

describe("departureInstant", () => {
  it("reads the stored instant, not the flightDate label", () => {
    assert.equal(
      departureInstant({ flightDate: "2025-09-13", departureTime: "2025-09-14T05:24:00Z" }),
      Date.parse("2025-09-14T05:24:00Z"),
    )
  })

  it("treats an unparseable time as absent rather than producing NaN", () => {
    assert.equal(
      departureInstant({ flightDate: "2025-09-13", departureTime: "not a date" }),
      Date.parse("2025-09-13T00:00:00Z"),
    )
  })
})

describe("isUpcomingFlight", () => {
  it("keeps a red-eye that boards after midnight out of the past list", () => {
    const redEye = { flightDate: "2025-09-13", departureTime: "2025-09-14T00:30:00Z" }
    assert.equal(isUpcomingFlight(redEye, "2025-09-14"), true)
  })

  it("counts a flight that already left earlier today as still upcoming", () => {
    const earlier = { flightDate: "2025-09-14", departureTime: "2025-09-14T06:00:00Z" }
    assert.equal(isUpcomingFlight(earlier, "2025-09-14"), true)
  })

  it("counts yesterday's flight as past", () => {
    const yesterday = { flightDate: "2025-09-13", departureTime: "2025-09-13T22:27:00Z" }
    assert.equal(isUpcomingFlight(yesterday, "2025-09-14"), false)
  })
})

describe("findNextFlight", () => {
  // SIN 00:55 on Dec 31, home again on Jan 4.
  const outbound = { flightDate: "2026-12-31", departureTime: "2026-12-30T16:55:00Z" }
  const homeward = { flightDate: "2027-01-04", departureTime: "2027-01-04T05:00:00Z" }
  const at = (iso: string) => Date.parse(iso)

  it("moves on once today's flight has left", () => {
    const next = findNextFlight([outbound, homeward], "2026-12-31", at("2026-12-31T00:03:00Z"))
    assert.equal(next, homeward)
  })

  it("keeps today's flight until it leaves", () => {
    const next = findNextFlight([outbound, homeward], "2026-12-31", at("2026-12-30T16:54:00Z"))
    assert.equal(next, outbound)
  })

  it("returns null when every flight has left", () => {
    assert.equal(findNextFlight([outbound], "2026-12-31", at("2026-12-31T00:03:00Z")), null)
  })

  it("picks the soonest departure whatever order the rows come in", () => {
    const next = findNextFlight([homeward, outbound], "2026-12-30", at("2026-12-30T10:00:00Z"))
    assert.equal(next, outbound)
  })

  it("finds a red-eye filed under yesterday that has not left yet", () => {
    const redEye = { flightDate: "2026-12-30", departureTime: "2026-12-31T00:30:00Z" }
    assert.equal(findNextFlight([redEye], "2026-12-31", at("2026-12-31T00:10:00Z")), redEye)
  })

  it("keeps a flight with no known time through its own day, then drops it", () => {
    const untimed = { flightDate: "2026-12-31", departureTime: null }
    assert.equal(findNextFlight([untimed], "2026-12-31", at("2026-12-31T12:00:00Z")), untimed)
    assert.equal(findNextFlight([untimed], "2027-01-01", at("2027-01-01T01:00:00Z")), null)
  })
})
