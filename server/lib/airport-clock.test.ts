import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { airportClock } from "./airport-timezones"

describe("airportClock", () => {
  it("reads the date and time on the wall at the airport", () => {
    assert.deepEqual(airportClock(new Date("2027-03-09T17:10:00Z"), "SIN"), {
      date: "2027-03-10",
      time: "01:10",
    })
    assert.deepEqual(airportClock(new Date("2027-07-01T03:30:00Z"), "jfk"), {
      date: "2027-06-30",
      time: "23:30",
    })
  })
  it("does not guess a zone", () => {
    assert.equal(airportClock(new Date(), "ZZZ"), null)
  })
})
