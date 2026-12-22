import { describe, expect, test } from "bun:test"
import { dayFlights } from "./day-flights"

const flight = (time: string | null, airport: string | null = "TPE") => ({
  flightNumber: "TR866",
  time,
  airport,
  timeZone: "Asia/Taipei",
})

describe("dayFlights", () => {
  test("has nothing to show on a day without flights", () => {
    expect(dayFlights(null, undefined)).toEqual([])
  })

  test("says where you land and where you take off", () => {
    const titles = dayFlights(flight("2026-12-31T05:35:00Z"), flight("2026-12-31T20:00:00Z", "KUL"))
    expect(titles.map((f) => f.title)).toEqual(["Land at TPE", "Take off from KUL"])
  })

  test("puts a flight that leaves before the other lands first", () => {
    const rows = dayFlights(flight("2026-12-31T09:00:00Z"), flight("2026-12-31T05:00:00Z"))
    expect(rows.map((f) => f.kind)).toEqual(["departure", "arrival"])
  })

  test("lands first when a time is missing", () => {
    expect(dayFlights(flight(null), flight("2026-12-31T05:00:00Z")).map((f) => f.kind)).toEqual([
      "arrival",
      "departure",
    ])
  })

  test("still reads well without an airport", () => {
    const rows = dayFlights(flight(null, null), flight(null, null))
    expect(rows.map((f) => f.title)).toEqual(["Landing", "Taking off"])
  })
})
