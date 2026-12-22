import { describe, expect, it } from "bun:test"
import { reviewItinerary, type ReviewableActivity, type ReviewableDay } from "./itinerary-review"

const stop = (id: string, over: Partial<ReviewableActivity> = {}): ReviewableActivity => ({
  id,
  name: id,
  type: "attraction",
  lat: null,
  lng: null,
  suggestedTime: "10:00",
  estimatedDurationMinutes: 30,
  sortOrder: 0,
  ...over,
})
const day = (dayNumber: number, activities: ReviewableActivity[]): ReviewableDay => ({
  id: `d${dayNumber}`,
  dayNumber,
  date: `2027-01-1${dayNumber}`,
  accommodationName: null,
  accommodationAddress: null,
  accommodationLat: null,
  accommodationLng: null,
  activities: activities.map((a, sortOrder) => ({ ...a, sortOrder })),
  travelSegments: [],
})
const found = (days: ReviewableDay[], code: string, dayId?: string) => {
  const { findings } = reviewItinerary(
    { id: "t", days },
    dayId ? { scope: "day", dayId } : { scope: "trip" },
  )
  return [...findings.critical, ...findings.warning, ...findings.suggestion].filter(
    (f) => f.code === code,
  )
}

describe("the same place twice", () => {
  const ueno = (id: string, over = {}) => stop(id, { name: "Ueno Park", placeId: "p1", ...over })

  it("gives one warning naming both days", () => {
    const result = found([day(1, [ueno("a")]), day(2, [ueno("b")])], "duplicate-place")
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ severity: "warning", dayId: "d2", activityIds: ["a", "b"] })
    expect(result[0]!.message).toBe("Ueno Park is on Day 1 and Day 2.")
  })

  it("shows on whichever of the two days is checked alone", () => {
    const days = [day(1, [ueno("a")]), day(2, [ueno("b")]), day(3, [stop("c")])]
    expect(found(days, "duplicate-place", "d1")).toHaveLength(1)
    expect(found(days, "duplicate-place", "d2")).toHaveLength(1)
    expect(found(days, "duplicate-place", "d3")).toHaveLength(0)
  })

  it("catches twice in one day", () => {
    const result = found([day(1, [ueno("a"), ueno("b")])], "duplicate-place")
    expect(result.map((f) => f.message)).toEqual(["Ueno Park is on Day 1 twice."])
  })

  it("leaves stays, stations and stops with no place alone", () => {
    for (const over of [{ type: "hotel" }, { type: "transport" }, { placeId: null }]) {
      expect(
        found([day(1, [ueno("a", over)]), day(2, [ueno("b", over)])], "duplicate-place"),
      ).toEqual([])
    }
  })
})

describe("doubling back", () => {
  const at = (id: string, lng: number, over = {}) => stop(id, { lat: 0, lng, ...over })
  const zigzag = [at("a", 0), at("b", 0.1), at("c", 0.02), at("d", 0.12)]

  it("suggests, without claiming, that another order is shorter", () => {
    const result = found([day(1, zigzag)], "backtracking-route")
    expect(result).toHaveLength(1)
    expect(result[0]!.severity).toBe("suggestion")
    expect(result[0]!.message).toContain("may")
  })

  it("needs four located stops", () => {
    expect(found([day(1, zigzag.slice(0, 3))], "backtracking-route")).toEqual([])
    const unplaced = [...zigzag.slice(0, 3), stop("d")]
    expect(found([day(1, unplaced)], "backtracking-route")).toEqual([])
  })

  it("ignores a small saving, in kilometres or in share", () => {
    const near = zigzag.map((s) => ({ ...s, lng: s.lng! / 20 }))
    expect(found([day(1, near)], "backtracking-route")).toEqual([])
    const far = [at("a", 0), at("b", 0.12), at("c", 0.1), at("d", 1)]
    expect(found([day(1, far)], "backtracking-route")).toEqual([])
  })

  it("says nothing about a day already in a line", () => {
    const line = [at("a", 0), at("b", 0.05), at("c", 0.1), at("d", 0.15)]
    expect(found([day(1, line)], "backtracking-route")).toEqual([])
  })

  it("does not count a detour the train station explains", () => {
    const viaStation = zigzag.map((s, i) => (i === 1 || i === 2 ? { ...s, type: "transport" } : s))
    expect(found([day(1, viaStation)], "backtracking-route")).toEqual([])
  })
})
