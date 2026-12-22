import { describe, expect, it } from "bun:test"
import {
  additionsOnly,
  fillMessage,
  planFill,
  placeNewStops,
  type ExistingStop,
  type NewStop,
} from "./fill-slots"

const at = (h: number, m = 0) => h * 60 + m
const stop = (o: Partial<ExistingStop> & { startMinutes: number | null }): ExistingStop => ({
  durationMinutes: 60,
  lat: null,
  lng: null,
  ...o,
})
const fresh = (o: Partial<NewStop> = {}): NewStop => ({
  preferredMinutes: at(12),
  durationMinutes: 60,
  lat: null,
  lng: null,
  window: null,
  ...o,
})

describe("placeNewStops", () => {
  it("keeps the preferred time when the slot is free", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: at(9) })],
      candidates: [fresh()],
    })
    expect(r).toEqual({ placed: [{ index: 0, startMinutes: at(12) }], skipped: [] })
  })

  it("moves to the nearest free time when the preferred one clashes", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: at(11, 30), durationMinutes: 90 })],
      candidates: [fresh()],
    })
    expect(r.placed).toEqual([{ index: 0, startMinutes: at(13, 15) }])
  })

  it("skips a stop when nothing within two hours fits", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: at(9), durationMinutes: 480 })],
      candidates: [fresh({ preferredMinutes: at(13) })],
    })
    expect(r).toEqual({ placed: [], skipped: [0] })
  })

  it("treats an existing stop without a duration as an hour long", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: at(12), durationMinutes: null })],
      candidates: [fresh()],
    })
    const start = r.placed[0]!.startMinutes
    expect(start + 60 <= at(12) || start >= at(13)).toBe(true)
  })

  it("leaves time to travel from a distant stop", () => {
    const far = placeNewStops({
      existing: [stop({ startMinutes: at(11), lat: 35.0, lng: 139.0 })],
      candidates: [fresh({ preferredMinutes: at(12, 30), lat: 35.3, lng: 139.0 })],
    })
    expect(far.placed[0]!.startMinutes).toBeGreaterThan(at(12, 30))
  })

  it("never starts before opening, runs past closing, or runs past midnight", () => {
    const opens = placeNewStops({
      existing: [],
      candidates: [
        fresh({ preferredMinutes: at(9), window: { openMinutes: at(10), closeMinutes: at(17) } }),
      ],
    })
    expect(opens.placed[0]!.startMinutes).toBe(at(10))
    const closes = placeNewStops({
      existing: [],
      candidates: [
        fresh({ preferredMinutes: at(17), window: { openMinutes: at(10), closeMinutes: at(17) } }),
      ],
    })
    expect(closes.placed[0]!.startMinutes).toBe(at(16))
    const late = placeNewStops({
      existing: [],
      candidates: [fresh({ preferredMinutes: at(23, 30) })],
    })
    expect(late.placed[0]!.startMinutes).toBe(at(23))
  })

  it("never overlaps two new stops", () => {
    const r = placeNewStops({ existing: [], candidates: [fresh(), fresh()] })
    const [a, b] = r.placed.map((p) => p.startMinutes).toSorted((x, y) => x - y)
    expect(b! - a!).toBeGreaterThanOrEqual(60)
  })

  it("ignores untimed stops when looking for room", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: null, durationMinutes: 600 })],
      candidates: [fresh()],
    })
    expect(r.placed[0]!.startMinutes).toBe(at(12))
  })

  it("places a stop with no preferred time in the first daytime gap", () => {
    const r = placeNewStops({
      existing: [stop({ startMinutes: at(9) })],
      candidates: [fresh({ preferredMinutes: null })],
    })
    expect(r.placed[0]!.startMinutes).toBe(at(10, 15))
  })
})

describe("planFill", () => {
  const row = (id: string, suggestedTime: string | null, sortOrder: number) => ({
    id,
    suggestedTime,
    sortOrder,
    estimatedDurationMinutes: 60,
    lat: null,
    lng: null,
  })
  const suggestion = (name: string, suggestedTime: string) => ({
    name,
    suggestedTime,
    estimatedDurationMinutes: 60,
    lat: null,
    lng: null,
    openingHours: null,
  })

  it("slots new stops by time and keeps the existing order, even an odd one", () => {
    const plan = planFill({
      date: "2027-01-11",
      existing: [row("late", "15:00", 0), row("early", "09:00", 1), row("untimed", null, 2)],
      suggestions: [suggestion("Lunch", "12:00")],
    })
    expect(plan.order.filter((o) => "id" in o)).toEqual([
      { id: "late" },
      { id: "early" },
      { id: "untimed" },
    ])
    expect(plan.inserts).toEqual([{ index: 0, suggestedTime: "12:00" }])
    expect(plan.skippedNames).toEqual([])
  })

  it("puts lunch between breakfast and dinner", () => {
    const plan = planFill({
      date: "2027-01-11",
      existing: [row("am", "09:00", 0), row("pm", "19:00", 1)],
      suggestions: [suggestion("Lunch", "12:00")],
    })
    expect(plan.order).toEqual([{ id: "am" }, { insert: 0 }, { id: "pm" }])
  })

  it("names what did not fit", () => {
    const plan = planFill({
      date: "2027-01-11",
      existing: [{ ...row("tour", "08:00", 0), estimatedDurationMinutes: 720 }],
      suggestions: [suggestion("Ueno Park", "13:00")],
    })
    expect(plan.inserts).toEqual([])
    expect(plan.skippedNames).toEqual(["Ueno Park"])
  })
})

describe("additionsOnly", () => {
  it("drops everything the model wants to do to existing stops", () => {
    const only = additionsOnly({
      message: "Added 1 activity",
      newActivities: [{ name: "Lunch" }],
      removals: [{ name: "Museum", reason: "far" }],
      updates: [{ name: "Museum", suggestedTime: "10:00" }],
      orderedActivities: [{ id: "a", name: "Museum", suggestedTime: "10:00" }],
      shouldOptimize: true,
    })
    expect(only).toEqual({
      message: "Added 1 activity",
      newActivities: [{ name: "Lunch" }],
      removals: [],
      updates: [],
      orderedActivities: undefined,
      shouldOptimize: false,
    })
  })
})

describe("fillMessage", () => {
  it("says how many were added and names what was left out", () => {
    expect(
      fillMessage({ date: "2027-01-11", added: 2, skippedNames: [], unlocatedNames: [] }),
    ).toBe("Added 2 stops to Mon 11.")
    expect(
      fillMessage({
        date: "2027-01-11",
        added: 1,
        skippedNames: ["Ueno Park"],
        unlocatedNames: ["Old Cafe"],
      }),
    ).toBe("Added 1 stop to Mon 11. No room for Ueno Park. Couldn't find Old Cafe on Google Maps.")
  })

  it("says nothing was charged when nothing fits", () => {
    expect(
      fillMessage({ date: "2027-01-11", added: 0, skippedNames: ["X"], unlocatedNames: [] }),
    ).toBe("Nothing fits in Mon 11's free time. No credit used.")
  })
})
