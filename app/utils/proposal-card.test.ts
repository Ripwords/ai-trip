import { describe, expect, it } from "bun:test"
import type { Proposal } from "../types/proposal"
import {
  appliedProposalText,
  describeProposal,
  removalConfirmText,
  type CardDay,
} from "./proposal-card"

const base = { id: "p1", dayId: "d1", summary: "Makes room for lunch." }

const day: CardDay = {
  accommodationName: "Hotel Gracery",
  activities: [
    { id: "a", name: "Senso-ji", suggestedTime: "09:00", estimatedDurationMinutes: 90 },
    { id: "b", name: "Ueno Park", suggestedTime: "12:00", estimatedDurationMinutes: 60 },
    { id: "c", name: "Ginza", suggestedTime: null, estimatedDurationMinutes: null },
  ],
}

function card(rest: Record<string, unknown>, onDay: CardDay | undefined = day) {
  return describeProposal({ ...base, ...rest } as Proposal, onDay, "Day 1")
}

describe("describeProposal", () => {
  it("lists each stop an addition adds, with its time", () => {
    const c = card({
      kind: "add-activities",
      payload: {
        activities: [
          { name: "Daikokuya", suggestedTime: "13:00" },
          { name: "TeamLab", suggestedTime: "15:30" },
        ],
      },
    })
    expect(c).toEqual({
      headline: "Add 2 stops to Day 1",
      rows: [
        { name: "Daikokuya", detail: "1:00 PM" },
        { name: "TeamLab", detail: "3:30 PM" },
      ],
      applyLabel: "Add 2 stops",
      applicable: true,
    })
  })

  it("names the stop a removal removes, whatever the summary says", () => {
    const c = card({
      summary: "Remove Daikokuya",
      kind: "remove-activities",
      payload: { activityIds: ["b"] },
    })
    expect(c.headline).toBe("Remove Ueno Park from Day 1")
    expect(c.rows).toEqual([{ id: "b", name: "Ueno Park", detail: "12:00 PM" }])
    expect(c.applyLabel).toBe("Remove 1 stop")
  })

  it("counts the stops when a removal takes several", () => {
    const c = card({ kind: "remove-activities", payload: { activityIds: ["a", "c"] } })
    expect(c.headline).toBe("Remove 2 stops from Day 1")
    expect(c.rows[1]).toEqual({ id: "c", name: "Ginza", detail: "No time set" })
  })

  it("shows old and new times, and the duration only when it changes", () => {
    const c = card({
      kind: "reschedule",
      payload: {
        updates: [
          { activityId: "a", suggestedTime: "10:00", estimatedDurationMinutes: 90 },
          { activityId: "b", suggestedTime: "13:00", estimatedDurationMinutes: 45 },
          { activityId: "c", suggestedTime: "15:00", estimatedDurationMinutes: 60 },
        ],
      },
    })
    expect(c.headline).toBe("Change 3 times on Day 1")
    expect(c.rows.map((r) => r.detail)).toEqual([
      "9:00 AM → 10:00 AM",
      "12:00 PM → 1:00 PM, 1h → 45m",
      "No time set → 3:00 PM, 1h",
    ])
    expect(c.applyLabel).toBe("Change 3 times")
  })

  it("shows only the duration when the time stays put", () => {
    const c = card({
      kind: "reschedule",
      payload: {
        updates: [{ activityId: "a", suggestedTime: "09:00", estimatedDurationMinutes: 120 }],
      },
    })
    expect(c.rows[0]!.detail).toBe("9:00 AM, 1h 30m → 2h")
  })

  it("lists the full new order for a partial reorder and says times stay", () => {
    const c = card({ kind: "reorder-activities", payload: { orderedActivityIds: ["c"] } })
    expect(c.headline).toBe("Reorder Day 1")
    expect(c.rows.map((r) => r.name)).toEqual(["Ginza", "Senso-ji", "Ueno Park"])
    expect(c.note).toBe("Times stay the same")
    expect(c.applyLabel).toBe("Reorder Day 1")
  })

  it("shows an optimized route's new times when it has them", () => {
    const c = card({
      kind: "optimize-route",
      payload: {
        orderedActivities: [
          { id: "b", suggestedTime: "09:30" },
          { id: "a", suggestedTime: "11:00" },
        ],
      },
    })
    expect(c.headline).toBe("Reorder Day 1 and update times")
    expect(c.rows.map((r) => [r.name, r.detail])).toEqual([
      ["Ueno Park", "12:00 PM → 9:30 AM"],
      ["Senso-ji", "9:00 AM → 11:00 AM"],
      ["Ginza", "No time set"],
    ])
    expect(c.note).toBeUndefined()
  })

  it("does not promise new times for an optimized order without them", () => {
    const c = card({ kind: "optimize-route", payload: { orderedActivityIds: ["b", "a", "c"] } })
    expect(c.headline).toBe("Reorder Day 1")
    expect(c.note).toBe("Times stay the same")
  })

  it("says times will be recalculated when a route has neither order nor times", () => {
    const c = card({ kind: "optimize-route", payload: {} })
    expect(c.note).toBe("Times will be recalculated")
    expect(c.applicable).toBe(true)
  })

  it("shows the old stay and the new one", () => {
    const c = card({ kind: "set-accommodation", payload: { name: "Park Hyatt" } })
    expect(c.headline).toBe("Set stay for Day 1")
    expect(c.rows).toEqual([{ name: "Park Hyatt", detail: "Replaces Hotel Gracery" }])
    expect(c.applyLabel).toBe("Set stay")
  })

  it("drops the replaced stay when the day had none", () => {
    const c = card(
      { kind: "set-accommodation", payload: { name: "Park Hyatt" } },
      { ...day, accommodationName: null },
    )
    expect(c.rows).toEqual([{ name: "Park Hyatt", detail: "" }])
  })

  it("lists a stop that left the day and counts only the rest", () => {
    const c = card({
      kind: "remove-activities",
      activityNames: { gone: "Tokyo Tower" },
      payload: { activityIds: ["b", "gone"] },
    })
    expect(c.headline).toBe("Remove Ueno Park from Day 1")
    expect(c.rows[1]).toEqual({
      id: "gone",
      name: "Tokyo Tower",
      detail: "No longer on this day",
      gone: true,
    })
    expect(c.applyLabel).toBe("Remove 1 stop")
    expect(c.applicable).toBe(true)
  })

  it.each([
    { kind: "remove-activities", payload: { activityIds: ["gone"] } },
    {
      kind: "reschedule",
      payload: {
        updates: [{ activityId: "gone", suggestedTime: "10:00", estimatedDurationMinutes: 60 }],
      },
    },
    { kind: "reorder-activities", payload: { orderedActivityIds: ["gone"] } },
    { kind: "optimize-route", payload: { orderedActivityIds: ["gone"] } },
  ])("cannot be applied when every stop has left the day: $kind", (p: Record<string, unknown>) => {
    const c = card(p)
    expect(c.applicable).toBe(false)
    expect(c.rows.find((r) => r.id === "gone")).toMatchObject({ name: "A stop", gone: true })
  })

  it("cannot be applied when the day itself is gone", () => {
    const c = describeProposal(
      { ...base, kind: "remove-activities", payload: { activityIds: ["a"] } },
      undefined,
      "This day",
    )
    expect(c.applicable).toBe(false)
  })
})

describe("appliedProposalText", () => {
  const applied = (rest: Record<string, unknown>) =>
    appliedProposalText({ ...base, ...rest } as Proposal, "Day 1")

  it("says what was done without needing the stops to still be there", () => {
    expect(
      applied({
        kind: "remove-activities",
        activityNames: { b: "Ueno Park" },
        payload: { activityIds: ["b"] },
      }),
    ).toBe("Removed Ueno Park from Day 1")
    expect(applied({ kind: "remove-activities", payload: { activityIds: ["b"] } })).toBe(
      "Removed 1 stop from Day 1",
    )
    expect(
      applied({ kind: "add-activities", payload: { activities: [{ name: "Daikokuya" }] } }),
    ).toBe("Added Daikokuya to Day 1")
    expect(applied({ kind: "reschedule", payload: { updates: [{}, {}] } })).toBe(
      "Changed 2 times on Day 1",
    )
    expect(applied({ kind: "reorder-activities", payload: { orderedActivityIds: ["a"] } })).toBe(
      "Reordered Day 1",
    )
    expect(applied({ kind: "set-accommodation", payload: { name: "Park Hyatt" } })).toBe(
      "Set Park Hyatt as the stay for Day 1",
    )
  })
})

describe("removalConfirmText", () => {
  it("names every stop and says it can be undone", () => {
    expect(removalConfirmText(["Ueno Park", "Ginza"], { comments: 0, votes: 0, expenses: 0 })).toBe(
      "Removes Ueno Park and Ginza. You can undo this.",
    )
  })

  it("warns about what Undo cannot bring back", () => {
    expect(removalConfirmText(["Ueno Park"], { comments: 2, votes: 1, expenses: 1 })).toBe(
      "Removes Ueno Park. Undo brings the stop back, but not its 2 comments and 1 vote, and 1 expense stays unlinked.",
    )
    expect(removalConfirmText(["A", "B", "C"], { comments: 0, votes: 3, expenses: 0 })).toBe(
      "Removes A, B and C. Undo brings the stops back, but not their 3 votes.",
    )
    expect(removalConfirmText(["A"], { comments: 0, votes: 0, expenses: 2 })).toBe(
      "Removes A. Undo brings the stop back, but 2 expenses stay unlinked.",
    )
  })

  it("does not claim a clean undo when the check failed", () => {
    expect(removalConfirmText(["A"], null)).toBe(
      "Removes A. Undo brings the stop back, but not any comments, votes or expense links on it.",
    )
  })
})
