import { describe, expect, it } from "bun:test"
import type { Proposal } from "../types/proposal"
import {
  canApply,
  tickedKeys,
  appliedProposalText,
  describeProposal,
  removalConfirmText,
  type CardDay,
  touchedDays,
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
      keeps: "Keeps 3 other stops",
      applyLabel: "Add 2 stops",
      applicable: true,
    })
  })

  it("presents a day draft as suggestions, and says the plan is untouched", () => {
    const c = card({
      draft: true,
      kind: "add-activities",
      payload: { activities: [{ name: "Daikokuya", type: "restaurant", suggestedTime: "13:00" }] },
    })
    expect(c).toEqual({
      headline: "Suggested for Day 1",
      rows: [{ name: "Daikokuya", detail: "1:00 PM · Restaurant" }],
      keeps: "Your 3 stops stay as they are.",
      applyLabel: "Add 1 stop",
      applicable: true,
    })
  })

  it("does not talk about existing stops when a drafted day is empty", () => {
    const c = card(
      {
        draft: true,
        kind: "add-activities",
        payload: { activities: [{ name: "Daikokuya", suggestedTime: "13:00" }] },
      },
      { accommodationName: null, activities: [] },
    )
    expect(c.keeps).toBeUndefined()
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

describe("cards that keep the rest of the day", () => {
  it("counts the stops a change leaves alone", () => {
    const remove = (ids: string[]) =>
      card({ kind: "remove-activities", payload: { activityIds: ids } }).keeps
    expect(remove(["a"])).toBe("Keeps 2 other stops")
    expect(remove(["a", "b"])).toBe("Keeps 1 other stop")
    expect(remove(["a", "b", "c"])).toBeUndefined()
    expect(
      card({
        kind: "reschedule",
        payload: {
          updates: [{ activityId: "a", suggestedTime: "10:00", estimatedDurationMinutes: 90 }],
        },
      }).keeps,
    ).toBe("Keeps 2 other stops")
  })

  it("says nothing about other stops when the whole day is reordered", () => {
    const c = card({ kind: "reorder-activities", payload: { orderedActivityIds: ["b", "a"] } })
    expect(c.keeps).toBeUndefined()
  })
})

describe("swap, move and remember cards", () => {
  const context = { dayLabels: { d1: "Day 1", d3: "Day 3" }, mustRespect: "No stairs" }
  const drawn = (rest: Record<string, unknown>, extra = context) =>
    describeProposal({ ...base, ...rest } as Proposal, day, "Day 1", extra)

  it("shows what leaves and what takes its place", () => {
    const swap = {
      kind: "swap-activity",
      payload: { activityId: "b", activity: { name: "Yoyogi Park", suggestedTime: "12:00" } },
    }
    expect(drawn(swap)).toEqual({
      headline: "Swap Ueno Park for Yoyogi Park",
      rows: [
        { id: "b", name: "Ueno Park", detail: "Comes off Day 1" },
        { name: "Yoyogi Park", detail: "12:00 PM" },
      ],
      keeps: "Keeps 2 other stops",
      applyLabel: "Swap",
      applicable: true,
    })
  })

  it("cannot swap or move a stop that has left the day", () => {
    const activityNames = { x: "Old Cafe" }
    const swap = drawn({
      activityNames,
      kind: "swap-activity",
      payload: { activityId: "x", activity: { name: "Yoyogi Park", suggestedTime: "12:00" } },
    })
    expect(swap.applicable).toBe(false)
    expect(swap.headline).toBe("Swap Old Cafe for Yoyogi Park")
    expect(swap.rows[0]?.gone).toBe(true)
    const move = drawn({
      activityNames,
      kind: "move-activity",
      payload: { activityId: "x", toDayId: "d3", suggestedTime: "15:00" },
    })
    expect(move.applicable).toBe(false)
    expect(move.rows[0]?.gone).toBe(true)
  })

  it("names the day a stop moves to, with its new time", () => {
    const move = {
      kind: "move-activity",
      payload: { activityId: "b", toDayId: "d3", suggestedTime: "15:00" },
    }
    expect(drawn(move)).toEqual({
      headline: "Move Ueno Park to Day 3",
      rows: [{ id: "b", name: "Ueno Park", detail: "12:00 PM → 3:00 PM" }],
      keeps: "Keeps 2 other stops",
      applyLabel: "Move to Day 3",
      applicable: true,
    })
    expect(drawn(move, { ...context, dayLabels: { d1: "Day 1" } as never }).applicable).toBe(false)
  })

  it("shows the whole line that will be remembered", () => {
    const remember = { kind: "remember", payload: { text: "Vegetarian" } }
    const c = drawn(remember)
    expect(c.headline).toBe("Remember for this trip?")
    expect(c.rows).toEqual([{ name: "Vegetarian", detail: "" }])
    expect(c.note).toBe("Must respect will read: No stairs; Vegetarian")
    expect(c.applyLabel).toBe("Remember")
    expect(drawn(remember, { ...context, mustRespect: "" }).note).toBeUndefined()
  })

  it("says why a need cannot be added", () => {
    const remember = { kind: "remember", payload: { text: "No stairs" } }
    const known = drawn(remember)
    expect(known.applicable).toBe(false)
    expect(known.note).toBe("Already in Must respect.")
    const full = drawn(remember, { ...context, mustRespect: "x".repeat(299) })
    expect(full.applicable).toBe(false)
    expect(full.note).toBe("Must respect is full. Shorten it in trip settings first.")
  })

  it("says what was done once applied", () => {
    const text = (rest: Record<string, unknown>) =>
      appliedProposalText({ ...base, ...rest } as Proposal, "Day 1", context.dayLabels)
    expect(
      text({
        activityNames: { b: "Ueno Park" },
        kind: "swap-activity",
        payload: { activityId: "b", activity: { name: "Yoyogi Park" } },
      }),
    ).toBe("Swapped Ueno Park for Yoyogi Park on Day 1")
    expect(
      text({
        activityNames: { b: "Ueno Park" },
        kind: "move-activity",
        payload: { activityId: "b", toDayId: "d3", suggestedTime: "15:00" },
      }),
    ).toBe("Moved Ueno Park to Day 3")
    expect(text({ kind: "remember", payload: { text: "Vegetarian" } })).toBe(
      "Added to Must respect: Vegetarian",
    )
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

describe("tickedKeys", () => {
  const day = {
    accommodationName: null,
    activities: [
      { id: "a", name: "Ueno Park", suggestedTime: "09:00", estimatedDurationMinutes: 60 },
      { id: "b", name: "Ginza", suggestedTime: "11:00", estimatedDurationMinutes: 60 },
    ],
  }
  const removal: Proposal = {
    id: "p",
    dayId: "d",
    summary: "",
    kind: "remove-activities",
    payload: { activityIds: ["a", "b", "left"] },
  }

  it("starts with every row that is still there", () => {
    expect(tickedKeys(removal, day)).toEqual(["a", "b"])
  })

  it("keeps the traveler's ticks, in the card's order", () => {
    expect(tickedKeys(removal, day, ["b"])).toEqual(["b"])
    expect(tickedKeys(removal, day, ["b", "a", "left"])).toEqual(["a", "b"])
    expect(tickedKeys(removal, day, [])).toEqual([])
  })

  it("keeps every added stop, since none of them is on the day yet", () => {
    const activity = {
      name: "Cafe",
      type: "cafe" as const,
      description: "",
      suggestedTime: "10:00",
      estimatedDurationMinutes: 30,
      costEstimate: 0,
      tags: [],
    }
    const add: Proposal = {
      id: "p",
      dayId: "d",
      summary: "",
      kind: "add-activities",
      payload: { activities: [activity, activity] },
    }
    expect(tickedKeys(add, day)).toEqual(["0", "1"])
  })
})

describe("canApply", () => {
  const onDay: CardDay = {
    accommodationName: null,
    activities: [
      { id: "a", name: "Ueno Park", suggestedTime: "09:00", estimatedDurationMinutes: 60 },
      { id: "b", name: "Ginza", suggestedTime: "11:00", estimatedDurationMinutes: 60 },
    ],
  }
  const removal: Proposal = {
    id: "p",
    dayId: "d",
    summary: "",
    kind: "remove-activities",
    payload: { activityIds: ["a", "b"] },
  }

  it("needs at least one ticked row", () => {
    expect(canApply(removal, onDay, {})).toBe(true)
    expect(canApply(removal, onDay, {}, ["b"])).toBe(true)
    expect(canApply(removal, onDay, {}, [])).toBe(false)
  })

  it("does not ask for ticks on a card that has none", () => {
    const remember: Proposal = {
      id: "p",
      dayId: "d",
      summary: "",
      kind: "remember",
      payload: { text: "Vegetarian" },
    }
    expect(canApply(remember, undefined, {})).toBe(true)
    expect(canApply(remember, undefined, { mustRespect: "Vegetarian" })).toBe(false)
  })
})

describe("touchedDays", () => {
  const base = { id: "p", dayId: "d1", summary: "" }
  it("counts both days of a move and no day for a trip note", () => {
    const move: Proposal = {
      ...base,
      kind: "move-activity",
      payload: { activityId: "a", toDayId: "d2", suggestedTime: "16:00" },
    }
    const remember: Proposal = { ...base, kind: "remember", payload: { text: "Vegetarian" } }
    const remove: Proposal = {
      ...base,
      kind: "remove-activities",
      payload: { activityIds: ["a"] },
    }
    expect(touchedDays(move)).toEqual(["d1", "d2"])
    expect(touchedDays(remember)).toEqual([])
    expect(touchedDays(remove)).toEqual(["d1"])
  })
})
