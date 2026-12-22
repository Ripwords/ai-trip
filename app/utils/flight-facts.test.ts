import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  deleteFlightPrompt,
  delayNotes,
  flightRoute,
  formatDuration,
  importSummary,
  layoverFactLine,
  legTimes,
  tripsForFlight,
} from "./flight-facts"

const UNKNOWN = {
  scheduledDepartureTime: null,
  actualDepartureTime: null,
  scheduledArrivalTime: null,
  actualArrivalTime: null,
}

describe("formatDuration", () => {
  it("drops the hours below an hour", () => {
    assert.equal(formatDuration(45), "45m")
  })

  it("drops the minutes on a whole hour", () => {
    assert.equal(formatDuration(360), "6h")
  })

  it("writes both parts otherwise", () => {
    assert.equal(formatDuration(493), "8h 13m")
  })

  it("formats a negative span as its magnitude", () => {
    assert.equal(formatDuration(-133), "2h 13m")
  })
})

describe("layoverFactLine", () => {
  const BASE = {
    scheduledMinutes: 360,
    inboundFlightNumber: "EK343",
    inboundArrivalDelayMinutes: null,
    outboundFlightNumber: "EK76",
    outboundDepartureDelayMinutes: null,
  }

  it("states the booked time beside the leg that slipped", () => {
    assert.equal(
      layoverFactLine({ ...BASE, outboundDepartureDelayMinutes: 133 }),
      "Booked 6h · EK76 left 2h 13m late",
    )
  })

  it("names both legs when both slipped", () => {
    assert.equal(
      layoverFactLine({
        ...BASE,
        inboundArrivalDelayMinutes: 20,
        outboundDepartureDelayMinutes: 133,
      }),
      "Booked 6h · EK343 landed 20m late · EK76 left 2h 13m late",
    )
  })

  it("says early when a leg ran ahead of schedule", () => {
    assert.equal(
      layoverFactLine({ ...BASE, inboundArrivalDelayMinutes: -20 }),
      "Booked 6h · EK343 landed 20m early",
    )
  })

  it("omits the booked clause when the booked time is unknown", () => {
    assert.equal(
      layoverFactLine({ ...BASE, scheduledMinutes: null, outboundDepartureDelayMinutes: 133 }),
      "EK76 left 2h 13m late",
    )
  })

  it("drops a delay of exactly zero rather than calling it 0m late", () => {
    assert.equal(
      layoverFactLine({
        ...BASE,
        inboundArrivalDelayMinutes: 0,
        outboundDepartureDelayMinutes: 0,
      }),
      "Booked 6h",
    )
  })

  it("is null when nothing factual survives", () => {
    assert.equal(layoverFactLine({ ...BASE, scheduledMinutes: null }), null)
  })
})

describe("delayNotes", () => {
  it("gives each note the zone of the airport it happened at", () => {
    const notes = delayNotes({
      scheduledDepartureTime: "2026-08-16T04:25:00Z",
      actualDepartureTime: "2026-08-16T05:00:00Z",
      scheduledArrivalTime: "2026-08-16T06:50:00Z",
      actualArrivalTime: "2026-08-16T07:30:00Z",
      departureTimeZone: "Asia/Tokyo",
      arrivalTimeZone: "Asia/Taipei",
    })
    assert.deepEqual(
      notes.map((note) => note.timeZone),
      ["Asia/Tokyo", "Asia/Taipei"],
    )
  })

  it("reports the departure before the arrival", () => {
    assert.deepEqual(
      delayNotes({
        scheduledDepartureTime: "2026-08-16T14:00:00Z",
        actualDepartureTime: "2026-08-16T16:13:00Z",
        scheduledArrivalTime: "2026-08-16T20:00:00Z",
        actualArrivalTime: "2026-08-16T21:50:00Z",
      }),
      [
        {
          label: "Left 2h 13m late",
          scheduledTime: "2026-08-16T14:00:00.000Z",
          timeZone: null,
          tone: "late",
        },
        {
          label: "Landed 1h 50m late",
          scheduledTime: "2026-08-16T20:00:00.000Z",
          timeZone: null,
          tone: "late",
        },
      ],
    )
  })

  it("reports only the end that moved", () => {
    assert.deepEqual(
      delayNotes({
        scheduledDepartureTime: "2026-08-16T14:00:00Z",
        actualDepartureTime: "2026-08-16T14:00:00Z",
        scheduledArrivalTime: "2026-08-16T20:00:00Z",
        actualArrivalTime: "2026-08-16T19:40:00Z",
      }),
      [
        {
          label: "Landed 20m early",
          scheduledTime: "2026-08-16T20:00:00.000Z",
          timeZone: null,
          tone: "early",
        },
      ],
    )
  })

  it("is empty when no actual is known", () => {
    assert.deepEqual(
      delayNotes({
        ...UNKNOWN,
        scheduledDepartureTime: "2026-08-16T14:00:00Z",
        scheduledArrivalTime: "2026-08-16T20:00:00Z",
      }),
      [],
    )
  })

  it("reads Date columns the same as ISO strings", () => {
    assert.deepEqual(
      delayNotes({
        ...UNKNOWN,
        scheduledDepartureTime: new Date("2026-08-16T14:00:00Z"),
        actualDepartureTime: new Date("2026-08-16T16:13:00Z"),
      }),
      [
        {
          label: "Left 2h 13m late",
          scheduledTime: "2026-08-16T14:00:00.000Z",
          timeZone: null,
          tone: "late",
        },
      ],
    )
  })
})

describe("flightRoute", () => {
  it("joins both airports", () => {
    assert.equal(flightRoute({ departureAirport: "KIX", arrivalAirport: "TPE" }), "KIX → TPE")
  })

  it("shows only the airport it knows", () => {
    assert.equal(flightRoute({ departureAirport: "KIX", arrivalAirport: null }), "from KIX")
    assert.equal(flightRoute({ departureAirport: null, arrivalAirport: "TPE" }), "to TPE")
  })

  it("is null when neither airport is known", () => {
    assert.equal(flightRoute({ departureAirport: null, arrivalAirport: null }), null)
  })
})

describe("legTimes", () => {
  it("reads each airport's own clock and leaves out a missing one", () => {
    const dep = "2027-01-04 13:25+09:00"
    const arr = "2027-01-04 16:05+08:00"
    assert.equal(legTimes(dep, arr), "13:25–16:05")
    assert.equal(legTimes(dep, null), "leaves 13:25")
    assert.equal(legTimes(null, arr), "lands 16:05")
    assert.equal(legTimes(null, null), null)
  })
})

describe("deleteFlightPrompt", () => {
  const flight = { flightNumber: "SQ638", flightDate: "2026-12-28" }

  it("names the flight and its day", () => {
    assert.equal(deleteFlightPrompt(flight).title, "Delete SQ638 on Dec 28, 2026?")
  })

  it("says which trip loses it too", () => {
    assert.match(deleteFlightPrompt({ ...flight, trip: { destination: "Tokyo" } }).message, /Tokyo/)
    assert.doesNotMatch(deleteFlightPrompt(flight).message, /trip/)
  })
})

describe("tripsForFlight", () => {
  const trip = (id: string, startDate: string, endDate: string) => ({ id, startDate, endDate })
  const past = trip("past", "2026-03-01", "2026-03-05")
  const soon = trip("soon", "2026-12-29", "2027-01-04")
  const later = trip("later", "2027-03-05", "2027-03-11")

  it("puts the trip the flight belongs to first, counting the day before and after", () => {
    const ids = (date: string) =>
      tripsForFlight([later, soon, past], date, "2026-12-22").map((t) => t.id)
    assert.deepEqual(ids("2026-12-28"), ["soon", "later"])
    assert.deepEqual(ids("2027-01-05"), ["soon", "later"])
    assert.deepEqual(ids("2027-03-04"), ["later", "soon"])
  })

  it("offers past trips to a past flight", () => {
    assert.equal(tripsForFlight([later, soon, past], "2026-03-01", "2026-12-22")[0]?.id, "past")
  })

  it("keeps a trip that ends today", () => {
    assert.deepEqual(tripsForFlight([soon], "2027-02-01", "2027-01-04"), [soon])
    assert.deepEqual(tripsForFlight([soon], "2027-02-01", "2027-01-05"), [])
  })
})

describe("importSummary", () => {
  it("says only what happened", () => {
    assert.equal(importSummary({ fresh: 12, known: 0, unreadable: 0 }), "12 new flights.")
    assert.equal(
      importSummary({ fresh: 1, known: 3, unreadable: 2 }),
      "1 new flight. 3 are already in your flights. 2 rows can't be read and will be skipped.",
    )
    assert.equal(
      importSummary({ fresh: 0, known: 1, unreadable: 0 }),
      "1 is already in your flights.",
    )
    assert.equal(importSummary({ fresh: 0, known: 0, unreadable: 0 }), "No flights in this file.")
  })
})
