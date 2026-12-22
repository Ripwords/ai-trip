import { describe, expect, it } from "bun:test"
import { openingDay } from "./first-day"

const day = (n: number, stops: number) => ({
  id: `d${n}`,
  dayNumber: n,
  date: `2027-01-1${n}`,
  activities: Array.from({ length: stops }, () => ({})),
})

describe("openingDay", () => {
  it("opens on today during the trip, even when nothing is planned", () => {
    expect(openingDay([day(1, 2), day(2, 0), day(3, 1)], "2027-01-12")).toBe("d2")
  })
  it("opens on the first day with stops before and after the trip", () => {
    const days = [day(3, 1), day(1, 0), day(2, 4)]
    expect(openingDay(days, "2026-12-22")).toBe("d2")
    expect(openingDay(days, "2027-03-01")).toBe("d2")
  })
  it("opens on the first day when no day has stops", () => {
    expect(openingDay([day(2, 0), day(1, 0)], "2026-12-22")).toBe("d1")
  })
  it("has nothing to open without days", () => {
    expect(openingDay([], "2026-12-22")).toBeNull()
  })
})
