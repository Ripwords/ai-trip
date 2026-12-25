import { describe, expect, it } from "bun:test"
import {
  dayNotesKey,
  dayNoteView,
  holidayLines,
  holidayText,
  periodText,
  type TripDayNote,
} from "./day-notes"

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

const goldenWeek = {
  id: "golden-week",
  name: "Golden Week",
  effect: "Trains and hotels fill up early.",
  estimated: false,
  from: "2027-04-29",
  to: "2027-05-05",
  place: "Japan",
}
const eid = { ...holiday, name: "Hari Raya Aidilfitri", place: "Malaysia", estimated: true }
const HOURS = "Check opening hours before you go."

describe("holidayLines", () => {
  it("names each holiday once, with every place it is in", () => {
    const abroad = { ...holiday, place: "Thailand" }
    expect(holidayLines(note({ holidays: [holiday, abroad, eid] }))).toEqual([
      "Public holiday: Constitution Day, Japan and Thailand",
      "Expected around this day: Hari Raya Aidilfitri, Malaysia",
    ])
  })

  it("leaves out busy periods and unknown countries", () => {
    expect(holidayLines(note({ periods: [goldenWeek], unknown: ["Nepal"] }))).toEqual([])
  })
})

describe("dayNoteView", () => {
  it("says a single holiday in one line, with nothing to open", () => {
    expect(dayNoteView(note({ holidays: [holiday] }))).toEqual({
      first: `Public holiday: Constitution Day, Japan. ${HOURS}`,
      more: 0,
      rest: [],
    })
  })

  it("keeps a moon-based date expected in the line that always shows", () => {
    expect(dayNoteView(note({ holidays: [eid], periods: [goldenWeek] })).first).toBe(
      "Expected around this day: Hari Raya Aidilfitri, Malaysia",
    )
  })

  it("puts everything after the first behind a count", () => {
    const other = { ...holiday, name: "Labour Day", place: "Thailand" }
    expect(
      dayNoteView(note({ holidays: [holiday, other], periods: [goldenWeek], unknown: ["Nepal"] })),
    ).toEqual({
      first: "Public holiday: Constitution Day, Japan",
      more: 3,
      rest: [
        "Public holiday: Labour Day, Thailand",
        HOURS,
        "Golden Week, Japan, 29 Apr to 5 May. Trains and hotels fill up early.",
        "We don't have public holiday dates for Nepal.",
      ],
    })
  })

  it("shows a busy period's name first and what it means behind it", () => {
    expect(dayNoteView(note({ periods: [goldenWeek] }))).toEqual({
      first: "Golden Week, Japan, 29 Apr to 5 May",
      more: 0,
      rest: ["Trains and hotels fill up early."],
    })
  })

  it("says the same holiday, period and advice in two countries once", () => {
    const newYear = { ...goldenWeek, name: "Lunar New Year", effect: "Some shops may close." }
    const view = dayNoteView(
      note({
        holidays: [
          { ...holiday, name: "Chinese New Year", place: "Malaysia" },
          { ...holiday, name: "Chinese New Year", place: "Singapore" },
        ],
        periods: [
          { ...newYear, place: "Malaysia" },
          { ...newYear, place: "Singapore" },
          { ...newYear, name: "School holidays", place: "Singapore" },
        ],
      }),
    )
    expect(view.first).toBe("Public holiday: Chinese New Year, Malaysia and Singapore")
    expect(view.more).toBe(2)
    expect(view.rest).toEqual([
      HOURS,
      "Lunar New Year, Malaysia and Singapore, 29 Apr to 5 May. School holidays, Singapore, 29 Apr to 5 May. Some shops may close.",
    ])
  })

  it("says when a country's holidays are not known", () => {
    expect(dayNoteView(note({ unknown: ["Nepal", "Qatar"] }))).toEqual({
      first: "We don't have public holiday dates for Nepal and Qatar.",
      more: 0,
      rest: [],
    })
  })
})

describe("wording", () => {
  it("says when a holiday only starts later in the day", () => {
    const eve = { ...holiday, name: "Christmas Eve", place: "Queensland", startsAt: "18:00" }
    expect(holidayText(eve)).toBe("Christmas Eve, a public holiday in Queensland from 6:00 PM")
    expect(dayNoteView(note({ holidays: [eve] })).first).toStartWith(
      "Public holiday from 6:00 PM: Christmas Eve, Queensland.",
    )
    expect(holidayText({ ...eve, estimated: true, startsAt: "13:30" })).toBe(
      "Christmas Eve is expected around this day in Queensland, from 1:30 PM",
    )
  })

  it("says a moon-based period is expected around its dates", () => {
    expect(periodText({ ...goldenWeek, name: "Ramadan", estimated: true })).toBe(
      "Ramadan in Japan, expected around 29 Apr to 5 May",
    )
  })
})

describe("dayNotesKey", () => {
  const stop = { id: "a", lat: 1, lng: 2, address: "X", name: "Museum" }
  const day = {
    id: "d1",
    dayNumber: 1,
    date: "2027-05-03",
    accommodationName: "Hotel",
    accommodationLat: 1,
    accommodationLng: 2,
    accommodationAddress: "Y",
    notes: null as string | null,
    activities: [stop, { ...stop, id: "b" }],
  }
  const trip = { countryCode: "JP" as string | null, days: [day] }
  const key = dayNotesKey(trip)

  it("changes with the destination, a date, a stay or a stop's place", () => {
    for (const changed of [
      { ...trip, countryCode: "SG" },
      { ...trip, days: [{ ...day, date: "2027-08-09" }] },
      { ...trip, days: [{ ...day, accommodationLat: 3 }] },
      { ...trip, days: [{ ...day, accommodationName: "Hotel B" }] },
      { ...trip, days: [{ ...day, activities: [{ ...stop, lat: 3 }, day.activities[1]!] }] },
      { ...trip, days: [{ ...day, activities: [stop] }] },
      { ...trip, days: [] },
    ]) {
      expect(dayNotesKey(changed)).not.toBe(key)
    }
  })

  it("stays the same when only notes, names or the order of stops change", () => {
    const activities = day.activities.toReversed().map((a) => ({ ...a, name: "Other" }))
    expect(dayNotesKey({ ...trip, days: [{ ...day, notes: "hi", activities }] })).toBe(key)
  })
})
