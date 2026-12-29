import assert from "node:assert/strict"
import { describe, it } from "bun:test"
import {
  buildFeedEvents,
  generateFeedToken,
  hashFeedToken,
  serializeICalendar,
  type FeedEvent,
  type FeedFlight,
  type FeedReservation,
  type FeedStay,
} from "./calendar-feed"

const NOW = new Date("2026-12-07T10:00:00Z")

const flight: FeedFlight = {
  id: "f1",
  tripId: "t1",
  flightNumber: "AK179",
  flightDate: "2027-01-10",
  airline: "AirAsia X",
  departureAirport: "KIX",
  arrivalAirport: "TPE",
  departureTime: new Date("2027-01-10T01:30:00Z"),
  arrivalTime: new Date("2027-01-10T04:05:00Z"),
}

const stay: FeedStay = {
  id: "s1",
  tripId: "t1",
  name: "Hotel Gion",
  address: "1 Gion, Kyoto",
  checkIn: "2027-01-10",
  checkOut: "2027-01-13",
}

const reservation: FeedReservation = {
  id: "r1",
  tripId: "t1",
  type: "restaurant",
  source: "manual",
  status: "confirmed",
  name: "Kikunoi",
  provider: null,
  startDate: new Date("2027-01-11T10:00:00Z"),
  endDate: null,
}

const tripNames = new Map([["t1", "Kyoto"]])

function build(input: Partial<Parameters<typeof buildFeedEvents>[0]> = {}) {
  return buildFeedEvents({ flights: [], stays: [], reservations: [], tripNames, ...input })
}

function unfold(ics: string): string {
  return ics.replace(/\r\n /g, "")
}

describe("buildFeedEvents", () => {
  it("turns a flight into a timed event from departure to arrival", () => {
    const [event] = build({ flights: [flight] })
    assert.deepEqual(event, {
      uid: "flight-f1@plantrip.my",
      kind: "timed",
      title: "Flight AK179 KIX → TPE",
      start: flight.departureTime,
      end: flight.arrivalTime,
      location: "KIX",
      description: "AirAsia X · Kyoto",
    })
  })

  it("keeps a flight with no known times as an all-day event on its date", () => {
    const [event] = build({
      flights: [{ ...flight, departureTime: null, arrivalTime: null, airline: null, tripId: null }],
    })
    assert.equal(event?.kind, "allDay")
    assert.equal(event?.kind === "allDay" && event.start, "2027-01-10")
    assert.equal(event?.kind === "allDay" && event.end, "2027-01-11")
  })

  it("gives a flight with a departure but no arrival a one-hour block", () => {
    const [event] = build({ flights: [{ ...flight, arrivalTime: null }] })
    assert.equal(event?.kind, "timed")
    assert.equal(event?.kind === "timed" && event.end.toISOString(), "2027-01-10T02:30:00.000Z")
  })

  it("turns a stay into one all-day event that covers the check-out day", () => {
    const [event] = build({ stays: [stay] })
    assert.deepEqual(event, {
      uid: "stay-s1@plantrip.my",
      kind: "allDay",
      title: "Stay: Hotel Gion",
      start: "2027-01-10",
      // Exclusive end: the day after check-out, so the bar reaches check-out day.
      end: "2027-01-14",
      location: "1 Gion, Kyoto",
      description: "Kyoto",
    })
  })

  it("gives a reservation with no end a one-hour block", () => {
    const [event] = build({ reservations: [reservation] })
    assert.equal(event?.uid, "reservation-r1@plantrip.my")
    assert.equal(event?.title, "Restaurant: Kikunoi")
    assert.equal(event?.kind === "timed" && event.end.toISOString(), "2027-01-11T11:00:00.000Z")
  })

  it("skips reservations mirrored from a stay, cancelled ones, and ones with no start", () => {
    const events = build({
      reservations: [
        { ...reservation, id: "a", source: "stay" },
        { ...reservation, id: "b", status: "cancelled" },
        { ...reservation, id: "c", startDate: null },
      ],
    })
    assert.deepEqual(events, [])
  })

  describe("a flight booking beside a tracked flight", () => {
    const booking: FeedReservation = {
      ...reservation,
      id: "b1",
      type: "flight",
      name: "KIX-TPE",
      // Eight hours before the tracked departure.
      startDate: new Date("2027-01-09T17:30:00Z"),
    }
    const uids = (reservations: FeedReservation[], flights = [flight]) =>
      build({ flights, reservations }).map((e) => e.uid.split("@")[0])

    it("is left out, since the tracked flight has the airline's times", () => {
      assert.deepEqual(uids([booking]), ["flight-f1"])
    })

    it("stays when nothing tracked matches it", () => {
      assert.deepEqual(uids([booking], []), ["reservation-b1"])
      assert.deepEqual(uids([{ ...booking, tripId: "t2" }]), ["flight-f1", "reservation-b1"])
      const home = { ...booking, startDate: new Date("2027-01-13T09:00:00Z") }
      assert.deepEqual(uids([home]), ["flight-f1", "reservation-b1"])
    })

    it("hides only the closest booking for each tracked flight", () => {
      const connection = { ...booking, id: "b2", startDate: new Date("2027-01-10T12:00:00Z") }
      assert.deepEqual(uids([connection, booking]), ["flight-f1", "reservation-b2"])
    })

    it("never hides other kinds of booking", () => {
      assert.deepEqual(uids([{ ...booking, type: "transport" }]), ["flight-f1", "reservation-b1"])
    })
  })
})

describe("serializeICalendar", () => {
  it("wraps events in a named calendar with CRLF line endings", () => {
    const ics = serializeICalendar([], NOW)
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"))
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"))
    assert.match(ics, /PRODID:-\/\/Plantrip\/\/Calendar feed\/\/EN\r\n/)
    assert.match(ics, /X-WR-CALNAME:Plantrip\r\n/)
    assert.match(ics, /REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n/)
    assert.doesNotMatch(ics.replace(/\r\n/g, ""), /\n/)
  })

  it("writes timed events in UTC and all-day events as dates", () => {
    const ics = serializeICalendar(build({ flights: [flight], stays: [stay] }), NOW)
    assert.match(ics, /DTSTART:20270110T013000Z\r\n/)
    assert.match(ics, /DTEND:20270110T040500Z\r\n/)
    assert.match(ics, /DTSTART;VALUE=DATE:20270110\r\n/)
    assert.match(ics, /DTEND;VALUE=DATE:20270114\r\n/)
    assert.match(ics, /DTSTAMP:20261207T100000Z\r\n/)
    assert.match(ics, /UID:stay-s1@plantrip.my\r\n/)
  })

  it("escapes commas, semicolons, backslashes and newlines in text", () => {
    const event: FeedEvent = {
      uid: "x@plantrip.my",
      kind: "allDay",
      title: "A, B; C\\D",
      start: "2027-01-01",
      end: "2027-01-02",
      description: "line one\nline two",
    }
    const ics = unfold(serializeICalendar([event], NOW))
    assert.match(ics, /SUMMARY:A\\, B\\; C\\\\D\r\n/)
    assert.match(ics, /DESCRIPTION:line one\\nline two\r\n/)
  })

  it("folds lines longer than 75 octets without splitting a multi-byte character", () => {
    const title = "東京".repeat(40)
    const ics = serializeICalendar(
      [{ uid: "x@plantrip.my", kind: "allDay", title, start: "2027-01-01", end: "2027-01-02" }],
      NOW,
    )
    for (const line of ics.split("\r\n")) {
      assert.ok(Buffer.byteLength(line, "utf8") <= 75, `line too long: ${line}`)
      assert.ok(!line.includes("�"))
    }
    assert.match(unfold(ics), new RegExp(`SUMMARY:${title}\r\n`))
  })
})

describe("feed tokens", () => {
  it("generates long unguessable url-safe tokens", () => {
    const a = generateFeedToken()
    const b = generateFeedToken()
    assert.notEqual(a, b)
    assert.match(a, /^[A-Za-z0-9_-]{43}$/)
  })

  it("hashes a token to a stable sha256 hex digest", () => {
    assert.equal(hashFeedToken("abc"), hashFeedToken("abc"))
    assert.match(hashFeedToken("abc"), /^[0-9a-f]{64}$/)
    assert.notEqual(hashFeedToken("abc"), hashFeedToken("abd"))
  })
})
