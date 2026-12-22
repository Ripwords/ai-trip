import { describe, expect, it } from "bun:test"
import { dayLabel, daySummary, monthLabel, overlapsPrevious, stripDays } from "./day-facts"

const stop = (
  id: string,
  suggestedTime: string | null,
  estimatedDurationMinutes: number | null,
) => ({
  id,
  suggestedTime,
  estimatedDurationMinutes,
})

describe("dayLabel", () => {
  it("names the calendar day whatever the time zone", () => {
    expect(dayLabel("2027-01-11")).toBe("Mon 11 Jan")
    expect(monthLabel("2027-01-31")).toBe("Jan")
  })
})

describe("daySummary", () => {
  it("says when nothing is planned", () => {
    expect(daySummary([])).toEqual({ text: "Nothing planned", overlaps: 0 })
  })
  it("gives the count and the span of a fully timed day", () => {
    expect(daySummary([stop("a", "09:00", 60), stop("b", "20:00", 120)]).text).toBe(
      "2 stops, 9:00 AM to 10:00 PM",
    )
    expect(daySummary([stop("a", "09:00", 60)]).text).toBe("1 stop, 9:00 AM to 10:00 AM")
  })
  it("claims no end time when the last stop has no duration", () => {
    expect(daySummary([stop("a", "09:00", 60), stop("b", "20:00", null)]).text).toBe(
      "2 stops, from 9:00 AM",
    )
  })
  it("ends with the stop that ends last, not the one that starts last", () => {
    expect(daySummary([stop("a", "09:00", 600), stop("b", "10:00", 30)]).text).toBe(
      "2 stops, 9:00 AM to 7:00 PM",
    )
  })
  it("counts stops without a time", () => {
    expect(daySummary([stop("a", "09:00", 60), stop("b", null, 60)]).text).toBe(
      "2 stops, 9:00 AM to 10:00 AM, 1 without a time",
    )
    expect(daySummary([stop("a", null, null), stop("b", null, 30)]).text).toBe(
      "2 stops, no times yet",
    )
  })
  it("wraps an end time past midnight", () => {
    expect(daySummary([stop("a", "23:00", 120)]).text).toBe("1 stop, 11:00 PM to 1:00 AM")
  })
  it("counts overlaps, travel included", () => {
    const stops = [stop("a", "09:00", 60), stop("b", "10:00", 60), stop("c", "10:30", 60)]
    expect(daySummary(stops).overlaps).toBe(1)
    expect(daySummary(stops, [{ fromActivityId: "a", durationSeconds: 90 }]).overlaps).toBe(2)
  })
})

describe("overlapsPrevious", () => {
  it("is false for the first stop and around untimed stops", () => {
    const stops = [stop("a", "09:00", 60), stop("b", null, 60), stop("c", "09:30", 60)]
    expect([0, 1, 2].map((i) => overlapsPrevious(stops, i))).toEqual([false, false, false])
  })
})

describe("stripDays", () => {
  const day = (date: string, stops = 0) => ({
    id: date,
    date,
    activities: Array.from({ length: stops }),
  })

  it("names the month at the start and where it changes", () => {
    const strip = stripDays([day("2027-01-30"), day("2027-01-31"), day("2027-02-01")], "")
    expect(strip.map((d) => d.month)).toEqual(["Jan", null, "Feb"])
  })

  it("describes each day in words, today included", () => {
    const strip = stripDays(
      [day("2027-01-10", 1), day("2027-01-11", 6), day("2027-01-12")],
      "2027-01-11",
    )
    expect(strip.map((d) => d.label)).toEqual([
      "Sun 10 Jan, 1 stop",
      "Mon 11 Jan, today, 6 stops",
      "Tue 12 Jan, nothing planned",
    ])
    expect(strip.map((d) => d.isToday)).toEqual([false, true, false])
  })

  it("marks a day whose draft is waiting, in the picture and in words", () => {
    const strip = stripDays(
      [day("2027-01-10", 1), day("2027-01-11")],
      "",
      new Set(["2027-01-10", "2027-01-11"]),
    )
    expect(strip.map((d) => d.hasDraft)).toEqual([true, true])
    expect(strip.map((d) => d.label)).toEqual([
      "Sun 10 Jan, 1 stop, draft waiting",
      "Mon 11 Jan, draft waiting",
    ])
  })
})
