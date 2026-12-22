import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { remindersFor, type ReminderFlight, type ReminderTrip } from "./reminders"

const TODAY = "2027-03-09"
const trip = (over: Partial<ReminderTrip> = {}): ReminderTrip => ({
  id: "t1",
  title: "Lisbon",
  startDate: "2027-03-10",
  openItems: 0,
  ...over,
})
const flight = (over: Partial<ReminderFlight> = {}): ReminderFlight => ({
  number: "TP100",
  from: "SIN",
  to: "LIS",
  date: "2027-03-10",
  time: "10:20",
  terminal: null,
  tripId: "t1",
  ...over,
})
const run = (
  trips: ReminderTrip[],
  flights: ReminderFlight[],
  muted: "flights"[] | "trips"[] = [],
) => remindersFor({ today: TODAY, trips, flights, muted })

describe("remindersFor", () => {
  it("says a week before what is still open", () => {
    const [one, ...rest] = run([trip({ startDate: "2027-03-16", openItems: 3 })], [])
    assert.equal(rest.length, 0)
    assert.equal(one!.kind, "trips")
    assert.equal(one!.key, "trip:t1:week:2027-03-16")
    assert.deepEqual(one!.payload, {
      title: "Lisbon in a week",
      body: "3 things left on your checklist.",
      url: "/trips/t1",
      tag: "trip:t1",
    })
  })

  it("counts one thing as one thing", () => {
    const [one] = run([trip({ openItems: 1 })], [])
    assert.equal(one!.payload.body, "1 thing left on your checklist.")
  })

  it("puts the first flight in the day-before reminder instead of buzzing twice", () => {
    const all = run([trip({ openItems: 2 })], [flight()])
    assert.equal(all.length, 1)
    assert.equal(all[0]!.payload.title, "Lisbon tomorrow")
    assert.equal(
      all[0]!.payload.body,
      "TP100 leaves SIN at 10:20. 2 things left on your checklist.",
    )
  })

  it("sends the flight on its own when trip reminders are off", () => {
    const all = run([trip()], [flight({ terminal: "1" })], ["trips"])
    assert.equal(all.length, 1)
    assert.equal(all[0]!.kind, "flights")
    assert.equal(all[0]!.payload.title, "TP100 tomorrow at 10:20")
    assert.equal(all[0]!.payload.body, "SIN to LIS. Terminal 1.")
  })

  it("leaves the flight out when flight reminders are off", () => {
    const all = run([trip()], [flight()], ["flights"])
    assert.equal(all.length, 1)
    assert.equal(all[0]!.payload.body, "Open your plan to see day one.")
  })

  it("joins a connection into one notification, in the order they leave", () => {
    const all = run(
      [],
      [
        flight({ number: "EK191", from: "DXB", to: "LIS", time: "14:05" }),
        flight({ number: "EK353", from: "SIN", to: "DXB", time: "01:10" }),
      ],
    )
    assert.equal(all.length, 1)
    assert.equal(all[0]!.payload.title, "EK353 tomorrow at 01:10")
    assert.equal(all[0]!.payload.body, "SIN to DXB. Then EK191, DXB to LIS at 14:05.")
  })

  it("does not invent a time or an airport it was not given", () => {
    const [one] = run([], [flight({ time: null, from: null, to: null, tripId: null })])
    assert.equal(one!.payload.title, "TP100 tomorrow")
    assert.equal(one!.payload.body, "Open your flight details.")
    assert.equal(one!.payload.url, "/flights")
  })

  it("stays quiet on every other day", () => {
    for (const startDate of ["2027-03-09", "2027-03-11", "2027-03-15", "2027-03-17"])
      assert.deepEqual(run([trip({ startDate })], []), [], startDate)
    assert.deepEqual(run([], [flight({ date: "2027-03-09" })]), [])
  })

  it("counts days across a month end", () => {
    const all = remindersFor({
      today: "2027-02-28",
      trips: [trip({ startDate: "2027-03-01" })],
      flights: [],
      muted: [],
    })
    assert.equal(all[0]!.payload.title, "Lisbon tomorrow")
  })
})
