import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { CountdownTrip } from "./dashboard-briefing"
import {
  buildPreTripBriefing,
  getCountdownTrip,
  getTripJourneyKind,
  getPreTripCandidate,
} from "./dashboard-briefing"

const today = new Date("2026-06-01T12:00:00Z")

function trip(overrides: Partial<Parameters<typeof getPreTripCandidate>[0][number]> = {}) {
  return {
    id: "trip-1",
    destination: "Tokyo",
    startDate: "2026-06-07",
    endDate: "2026-06-12",
    days: [
      {
        accommodationName: "Hotel The Celestine Tokyo",
      },
    ],
    ...overrides,
  }
}

describe("dashboard briefing", () => {
  it("selects the nearest trip only inside the 7 day pre-trip window", () => {
    assert.equal(getPreTripCandidate([trip({ startDate: "2026-06-09" })], today), null)
    assert.equal(getPreTripCandidate([trip({ startDate: "2026-06-08" })], today)?.id, "trip-1")
    assert.equal(getPreTripCandidate([trip({ startDate: "2026-05-31" })], today), null)
  })

  it("uses an earlier linked flight as the travel start date", () => {
    const trips = [trip({ startDate: "2026-06-09", endDate: "2026-06-14" })]
    const flights = [
      {
        id: "flight-early",
        tripId: "trip-1",
        flightNumber: "TR469",
        flightDate: "2026-06-08",
        departureAirport: "KUL",
        arrivalAirport: "SIN",
        departureTime: "2026-06-08T11:15:00.000Z",
        arrivalTime: "2026-06-08T12:20:00.000Z",
        scheduledDepartureTime: "2026-06-08T11:15:00.000Z",
        actualDepartureTime: null,
        scheduledArrivalTime: "2026-06-08T12:20:00.000Z",
        actualArrivalTime: null,
        terminal: "2",
        gate: null,
        status: "scheduled",
      },
    ]

    assert.equal(getPreTripCandidate(trips, today, flights)?.id, "trip-1")

    const briefing = buildPreTripBriefing({
      trip: trips[0],
      today,
      flights,
      passports: [{ countryCode: "MY", expiryDate: "2031-01-01", isDefault: true }],
      visaByCountry: {
        SG: { visaStatus: "visa-free", maxStayDays: 30 },
      },
    })

    assert.ok(briefing)
    assert.equal(briefing.daysUntil, 7)
    assert.equal(briefing.departureDate, "2026-06-08")
    assert.equal(briefing.startDate, "2026-06-09")
  })

  it("shows the destination's scenery, then the sky once the flight is a day away", () => {
    const flight = {
      id: "flight-1",
      tripId: "trip-1",
      flightNumber: "MH88",
      flightDate: "2026-06-07",
      departureAirport: "KUL",
      arrivalAirport: "NRT",
      departureTime: null,
      arrivalTime: null,
      scheduledDepartureTime: null,
      actualDepartureTime: null,
      scheduledArrivalTime: null,
      actualArrivalTime: null,
      terminal: null,
      gate: null,
      status: "scheduled",
    }
    const sceneOn = (day: string, flights = [flight]) =>
      buildPreTripBriefing({
        trip: trip({ countryCode: "CH" }),
        flights,
        today: new Date(`${day}T00:00:00`),
      })?.scene

    assert.equal(sceneOn("2026-06-05"), "peaks")
    assert.equal(sceneOn("2026-06-06"), "sky")
    assert.equal(sceneOn("2026-06-06", []), "peaks")
  })

  it("includes layover visa checks but caps the side rail at three signals", () => {
    const briefing = buildPreTripBriefing({
      trip: trip(),
      today,
      flights: [
        {
          id: "flight-1",
          tripId: "trip-1",
          flightNumber: "TR808",
          flightDate: "2026-06-07",
          departureAirport: "SIN",
          arrivalAirport: "TPE",
          departureTime: "2026-06-07T00:20:00.000Z",
          arrivalTime: "2026-06-07T05:10:00.000Z",
          scheduledDepartureTime: "2026-06-07T00:20:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-07T05:10:00.000Z",
          actualArrivalTime: null,
          terminal: "1",
          gate: null,
          status: "scheduled",
        },
        {
          id: "flight-2",
          tripId: "trip-1",
          flightNumber: "BR184",
          flightDate: "2026-06-07",
          departureAirport: "TPE",
          arrivalAirport: "NRT",
          departureTime: "2026-06-07T08:20:00.000Z",
          arrivalTime: "2026-06-07T11:40:00.000Z",
          scheduledDepartureTime: "2026-06-07T08:20:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-07T11:40:00.000Z",
          actualArrivalTime: null,
          terminal: null,
          gate: null,
          status: "scheduled",
        },
      ],
      passports: [{ countryCode: "MY", expiryDate: "2031-01-01", isDefault: true }],
      visaByCountry: {
        JP: { visaStatus: "visa-free", maxStayDays: 90 },
        TW: { visaStatus: "unknown", maxStayDays: null },
      },
    })

    assert.ok(briefing)
    assert.equal(briefing.daysUntil, 6)
    assert.ok(briefing.signals.length <= 3)
    assert.ok(briefing.signals.some((signal) => /layover/i.test(signal.title)))
    assert.ok(briefing.chips.some((chip) => /TPE/.test(chip.label)))
  })

  it("does not label the final destination or return route as a layover", () => {
    const briefing = buildPreTripBriefing({
      trip: trip(),
      today,
      flights: [
        {
          id: "outbound-1",
          tripId: "trip-1",
          flightNumber: "TR469",
          flightDate: "2026-06-07",
          departureAirport: "KUL",
          arrivalAirport: "SIN",
          departureTime: "2026-06-07T11:15:00.000Z",
          arrivalTime: "2026-06-07T12:20:00.000Z",
          scheduledDepartureTime: "2026-06-07T11:15:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-07T12:20:00.000Z",
          actualArrivalTime: null,
          terminal: "2",
          gate: null,
          status: "scheduled",
        },
        {
          id: "outbound-2",
          tripId: "trip-1",
          flightNumber: "TR808",
          flightDate: "2026-06-07",
          departureAirport: "SIN",
          arrivalAirport: "NRT",
          departureTime: "2026-06-07T14:20:00.000Z",
          arrivalTime: "2026-06-07T20:40:00.000Z",
          scheduledDepartureTime: "2026-06-07T14:20:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-07T20:40:00.000Z",
          actualArrivalTime: null,
          terminal: null,
          gate: null,
          status: "scheduled",
        },
        {
          id: "return-1",
          tripId: "trip-1",
          flightNumber: "TR809",
          flightDate: "2026-06-12",
          departureAirport: "NRT",
          arrivalAirport: "SIN",
          departureTime: "2026-06-12T11:00:00.000Z",
          arrivalTime: "2026-06-12T17:20:00.000Z",
          scheduledDepartureTime: "2026-06-12T11:00:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-12T17:20:00.000Z",
          actualArrivalTime: null,
          terminal: null,
          gate: null,
          status: "scheduled",
        },
        {
          id: "return-2",
          tripId: "trip-1",
          flightNumber: "TR468",
          flightDate: "2026-06-12",
          departureAirport: "SIN",
          arrivalAirport: "KUL",
          departureTime: "2026-06-12T19:10:00.000Z",
          arrivalTime: "2026-06-12T20:15:00.000Z",
          scheduledDepartureTime: "2026-06-12T19:10:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-12T20:15:00.000Z",
          actualArrivalTime: null,
          terminal: null,
          gate: null,
          status: "scheduled",
        },
      ],
      passports: [{ countryCode: "MY", expiryDate: "2031-01-01", isDefault: true }],
      visaByCountry: {
        JP: { visaStatus: "visa-free", maxStayDays: 90 },
        MY: { visaStatus: "visa-free", maxStayDays: null },
        SG: { visaStatus: "unknown", maxStayDays: null },
      },
    })

    assert.ok(briefing)
    const layoverChip = briefing.chips.find((chip) => chip.label.startsWith("Layover:"))
    assert.equal(layoverChip?.label, "Layover: SG")
    assert.ok(!layoverChip?.label.includes("JP"))
    assert.ok(!layoverChip?.label.includes("MY"))
  })

  it("uses only the final linked flight to detect a homebound trip", () => {
    const flights = [
      {
        id: "outbound",
        tripId: "trip-1",
        flightNumber: "TR808",
        flightDate: "2026-06-07",
        departureAirport: "KUL",
        arrivalAirport: "NRT",
        departureTime: "2026-06-07T14:20:00.000Z",
        arrivalTime: "2026-06-07T20:40:00.000Z",
        scheduledDepartureTime: "2026-06-07T14:20:00.000Z",
        actualDepartureTime: null,
        scheduledArrivalTime: "2026-06-07T20:40:00.000Z",
        actualArrivalTime: null,
        terminal: null,
        gate: null,
        status: "scheduled",
      },
      {
        id: "return-connection",
        tripId: "trip-1",
        flightNumber: "TR809",
        flightDate: "2026-06-12",
        departureAirport: "NRT",
        arrivalAirport: "SIN",
        departureTime: "2026-06-12T11:00:00.000Z",
        arrivalTime: "2026-06-12T17:20:00.000Z",
        scheduledDepartureTime: "2026-06-12T11:00:00.000Z",
        actualDepartureTime: null,
        scheduledArrivalTime: "2026-06-12T17:20:00.000Z",
        actualArrivalTime: null,
        terminal: null,
        gate: null,
        status: "scheduled",
      },
      {
        id: "return-final",
        tripId: "trip-1",
        flightNumber: "TR468",
        flightDate: "2026-06-12",
        departureAirport: "SIN",
        arrivalAirport: "KUL",
        departureTime: "2026-06-12T19:10:00.000Z",
        arrivalTime: "2026-06-12T20:15:00.000Z",
        scheduledDepartureTime: "2026-06-12T19:10:00.000Z",
        actualDepartureTime: null,
        scheduledArrivalTime: "2026-06-12T20:15:00.000Z",
        actualArrivalTime: null,
        terminal: null,
        gate: null,
        status: "scheduled",
      },
    ]

    assert.equal(getTripJourneyKind(flights, { countryCode: "MY" }, "MY"), "homebound")
    assert.equal(getTripJourneyKind(flights, { countryCode: "MY" }, "JP"), "outbound")
    assert.equal(getTripJourneyKind(flights, { countryCode: "SG" }, "MY"), "outbound")
  })

  it("judges a connection on one clock, never on a real arrival against a booked departure", () => {
    // The inbound diverted and landed two days late; the onward leg has no
    // actual departure yet. Subtracting the booked departure from the real
    // arrival puts the two legs 36 hours apart in the wrong direction and
    // severs the itinerary, so SIN stops counting as a layover at all.
    const briefing = buildPreTripBriefing({
      trip: trip(),
      today,
      flights: [
        {
          id: "outbound-1",
          tripId: "trip-1",
          flightNumber: "TR469",
          flightDate: "2026-06-07",
          departureAirport: "KUL",
          arrivalAirport: "SIN",
          departureTime: "2026-06-07T11:15:00.000Z",
          arrivalTime: "2026-06-09T02:00:00.000Z",
          scheduledDepartureTime: "2026-06-07T11:15:00.000Z",
          actualDepartureTime: "2026-06-07T11:15:00.000Z",
          scheduledArrivalTime: "2026-06-07T12:20:00.000Z",
          actualArrivalTime: "2026-06-09T02:00:00.000Z",
          terminal: "2",
          gate: null,
          status: "delayed",
        },
        {
          id: "outbound-2",
          tripId: "trip-1",
          flightNumber: "TR808",
          flightDate: "2026-06-07",
          departureAirport: "SIN",
          arrivalAirport: "NRT",
          departureTime: "2026-06-07T14:20:00.000Z",
          arrivalTime: "2026-06-07T20:40:00.000Z",
          scheduledDepartureTime: "2026-06-07T14:20:00.000Z",
          actualDepartureTime: null,
          scheduledArrivalTime: "2026-06-07T20:40:00.000Z",
          actualArrivalTime: null,
          terminal: null,
          gate: null,
          status: "scheduled",
        },
      ],
      passports: [{ countryCode: "MY", expiryDate: "2031-01-01", isDefault: true }],
      visaByCountry: {
        JP: { visaStatus: "visa-free", maxStayDays: 90 },
        SG: { visaStatus: "unknown", maxStayDays: null },
      },
    })

    assert.ok(briefing)
    assert.ok(briefing.chips.some((chip) => chip.label === "Layover: SG"))
  })

  it("doesn't repeat the countdown or the listed tasks as a sentence", () => {
    const briefing = buildPreTripBriefing({ trip: trip(), today, flights: [], passports: [] })

    assert.ok(briefing)
    assert.ok(briefing.signals.some((signal) => signal.tone === "warn"))
    assert.equal(briefing.summary, "")
  })

  it("states the next flight's departure in the departure airport's local time", () => {
    const kixToTpe = {
      id: "flight-kix",
      tripId: "trip-1",
      flightNumber: "AK179",
      flightDate: "2026-06-07",
      departureAirport: "KIX",
      arrivalAirport: "TPE",
      departureTime: "2026-06-07T04:25:00.000Z",
      arrivalTime: "2026-06-07T06:50:00.000Z",
      scheduledDepartureTime: "2026-06-07T04:25:00.000Z",
      actualDepartureTime: null,
      scheduledArrivalTime: "2026-06-07T06:50:00.000Z",
      actualArrivalTime: null,
      departureTimeZone: "Asia/Tokyo",
      arrivalTimeZone: "Asia/Taipei",
      status: "scheduled",
    }

    const briefing = buildPreTripBriefing({ trip: trip(), today, flights: [kixToTpe] })

    assert.ok(briefing)
    assert.match(briefing.summary, /^AK179 leaves KIX at 01:25 PM\./)
    assert.ok(briefing.signals.some((signal) => signal.detail === "AK179 KIX → TPE at 01:25 PM"))
  })
})

describe("getCountdownTrip", () => {
  const countdownTrip = (overrides: Partial<CountdownTrip> = {}): CountdownTrip => ({
    id: "trip-1",
    startDate: "2026-12-31",
    status: "planning",
    days: [],
    ...overrides,
  })
  const activities = (n: number) => [{ activities: Array.from({ length: n }, () => ({})) }]
  const linkedFlight = { tripId: "trip-1" }

  it("skips a trip with no plan and no flights", () => {
    assert.equal(getCountdownTrip([countdownTrip()], [], "2026-12-09"), null)
  })

  it("shows a trip with three or more planned activities", () => {
    const trips = [countdownTrip({ days: activities(3) })]
    assert.equal(getCountdownTrip(trips, [], "2026-12-09")?.id, "trip-1")
  })

  it("shows a trip that has a linked flight even with nothing planned", () => {
    assert.equal(getCountdownTrip([countdownTrip()], [linkedFlight], "2026-12-09")?.id, "trip-1")
  })

  it("ignores flights linked to other trips", () => {
    const flights = [{ tripId: "trip-2" }, { tripId: null }]
    assert.equal(getCountdownTrip([countdownTrip()], flights, "2026-12-09"), null)
  })

  it("picks the soonest qualifying trip and skips started or cancelled ones", () => {
    const trips = [
      countdownTrip({ id: "later", startDate: "2027-02-01", days: activities(3) }),
      countdownTrip({ id: "cancelled", startDate: "2026-12-20", status: "cancelled" }),
      countdownTrip({ id: "today", startDate: "2026-12-09" }),
      countdownTrip({ id: "sooner", startDate: "2026-12-31" }),
    ]
    const flights = [{ tripId: "cancelled" }, { tripId: "today" }, { tripId: "sooner" }]
    assert.equal(getCountdownTrip(trips, flights, "2026-12-09")?.id, "sooner")
  })

  it("does not ask for a passport while the saved ones are unknown", () => {
    const today = new Date(2026, 5, 1)
    const trip = {
      id: "trip-1",
      destination: "Singapore",
      startDate: "2026-06-04",
      endDate: "2026-06-08",
    }
    const keys = (passports: [] | null) =>
      buildPreTripBriefing({ trip, today, passports })?.signals.map((signal) => signal.key)
    assert.ok(keys([])?.includes("passport-missing"))
    assert.ok(!keys(null)?.includes("passport-missing"))
  })
})
