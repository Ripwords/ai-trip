import { describe, expect, it } from "bun:test"
import { freeNights, nightsLabel, replacedStays, stayGroups, stayRun } from "./stay-nights"

/** One entry per day: the hotel that night, or null. Ids are d1, d2, … */
const trip = (...hotels: (string | null)[]) =>
  hotels.map((name, i) => ({
    id: `d${i + 1}`,
    dayNumber: i + 1,
    date: `2027-01-${10 + i}`,
    accommodationName: name,
    accommodationPlaceId: name && `place-${name}`,
    accommodationAddress: null,
    accommodationLat: name ? 35 : null,
    accommodationLng: name ? 139 : null,
  }))

describe("freeNights", () => {
  it("covers every night from this day, but not the departure day", () => {
    expect(freeNights(trip(null, null, null, null), "d2")).toEqual(["d2", "d3"])
  })
  it("stops before a night at another hotel", () => {
    expect(freeNights(trip(null, null, "B", null, null), "d1")).toEqual(["d1", "d2"])
  })
  it("carries on through the hotel being changed, then the free nights after it", () => {
    expect(freeNights(trip("A", "A", null, "B", null), "d1")).toEqual(["d1", "d2", "d3"])
  })
  it("still offers one night on a one-day trip and on the departure day", () => {
    expect(freeNights(trip(null), "d1")).toEqual(["d1"])
    expect(freeNights(trip(null, null, null), "d3")).toEqual(["d3"])
  })
  it("reads the days in order whatever order they arrive in", () => {
    expect(freeNights(trip(null, null, null).toReversed(), "d1")).toEqual(["d1", "d2"])
  })
  it("offers nothing for a day that is gone", () => {
    expect(freeNights(trip(null, null), "x")).toEqual([])
  })
})

describe("stayRun", () => {
  it("is the unbroken nights at this day's hotel, before and after", () => {
    const days = trip("A", "A", "A", "B", "A")
    expect(stayRun(days, "d2")).toEqual(["d1", "d2", "d3"])
    expect(stayRun(days, "d5")).toEqual(["d5"])
  })
  it("is empty without a stay", () => {
    expect(stayRun(trip(null, "A"), "d1")).toEqual([])
  })
})

describe("replacedStays", () => {
  it("names each other hotel once, and never the one being set", () => {
    const days = trip("A", "B", "B", "C", null)
    expect(replacedStays(days, ["d1", "d2", "d3", "d5"], "A")).toEqual(["B"])
  })
})

describe("stayGroups", () => {
  it("keeps what each night held, so Undo can put it all back", () => {
    const groups = stayGroups(trip("A", "A", null, "B"), ["d1", "d2", "d3", "d4"])
    expect(groups.map((g) => [g.dayIds, g.accommodationName])).toEqual([
      [["d1", "d2"], "A"],
      [["d3"], null],
      [["d4"], "B"],
    ])
    expect(groups[0]).toMatchObject({ accommodationPlaceId: "place-A", accommodationLat: 35 })
  })
})

describe("nightsLabel", () => {
  it("says which nights, in dates", () => {
    const days = trip("A", "A", null)
    expect(nightsLabel(days, ["d1"])).toBe("Night of Sun 10 Jan")
    expect(nightsLabel(days, ["d1", "d2"])).toBe("Nights of Sun 10 Jan to Mon 11 Jan")
  })
})
