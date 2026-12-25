import { describe, expect, it } from "bun:test"
import { dayNoteLines, type TripDayNote } from "./day-notes"

const note = (over: Partial<TripDayNote> = {}): TripDayNote => ({
  dayId: "d1",
  dayNumber: 1,
  date: "2027-05-03",
  holidays: [],
  periods: [],
  unknown: [],
  ...over,
})

const holiday = {
  name: "Constitution Day",
  estimated: false,
  scope: "national" as const,
  place: "Japan",
  activityIds: [],
}

describe("dayNoteLines", () => {
  it("names a holiday and asks to check, without saying anything is closed", () => {
    expect(dayNoteLines(note({ holidays: [holiday] }))).toEqual([
      "Constitution Day, a public holiday in Japan. Check opening hours before you go.",
    ])
  })

  it("says a moon-based date is expected, not certain", () => {
    const eid = { ...holiday, name: "Hari Raya Aidilfitri", place: "Malaysia", estimated: true }
    expect(dayNoteLines(note({ holidays: [eid] }))).toEqual([
      "Hari Raya Aidilfitri is expected around this day in Malaysia. Check opening hours before you go.",
    ])
  })

  it("asks to check once when two places have a holiday", () => {
    const other = { ...holiday, name: "Labour Day", place: "Thailand" }
    expect(dayNoteLines(note({ holidays: [holiday, other] }))).toEqual([
      "Constitution Day, a public holiday in Japan.",
      "Labour Day, a public holiday in Thailand. Check opening hours before you go.",
    ])
  })

  it("adds what a busy period means", () => {
    const period = {
      id: "golden-week",
      name: "Golden Week",
      effect: "Trains and hotels fill up early.",
      estimated: false,
      from: "2027-04-29",
      to: "2027-05-05",
      place: "Japan",
    }
    expect(dayNoteLines(note({ periods: [period] }))).toEqual([
      "Golden Week in Japan, 29 Apr to 5 May. Trains and hotels fill up early.",
    ])
  })

  it("says when a country's holidays are not known", () => {
    expect(dayNoteLines(note({ unknown: ["Nepal", "Qatar"] }))).toEqual([
      "We don't have public holiday dates for Nepal and Qatar.",
    ])
  })
})
