import { describe, expect, it } from "bun:test"
import {
  draftCost,
  draftedText,
  keptText,
  outlineOffer,
  type DayOutcome,
  type DayResult,
} from "./generation-plan"

describe("outlineOffer", () => {
  it("offers nothing without empty days, even with no credits", () => {
    expect(outlineOffer(0, 10, false)).toBe("nothing")
    expect(outlineOffer(0, 0, true)).toBe("nothing")
  })

  it("asks before buying an outline when credits cover it and every day", () => {
    expect(outlineOffer(4, 5, false)).toBe("buy")
    expect(outlineOffer(4, undefined, false)).toBe("buy")
  })

  it("spends scarce credits on days, not on the outline", () => {
    expect(outlineOffer(4, 4, false)).toBe("skip")
    expect(outlineOffer(4, 1, false)).toBe("skip")
  })

  it("reuses an outline that is already paid for", () => {
    expect(outlineOffer(4, 1, true)).toBe("reuse")
  })

  it("stops at zero credits instead of trying a day that must fail", () => {
    expect(outlineOffer(4, 0, false)).toBe("no-credits")
    expect(outlineOffer(4, 0, true)).toBe("no-credits")
  })
})

describe("draftCost", () => {
  it("says what the ticked days use", () => {
    expect(draftCost(3, 11)).toEqual({ text: "Uses 3 of your 11 AI credits.", affordable: true })
    expect(draftCost(1, 1)).toEqual({ text: "Uses 1 of your 1 AI credit.", affordable: true })
    expect(draftCost(2, undefined)).toEqual({ text: "Uses 2 AI credits.", affordable: true })
  })

  it("says how many days to untick when credits run short", () => {
    expect(draftCost(3, 2)).toEqual({
      text: "You have 2 AI credits left. Untick 1 day.",
      affordable: false,
    })
  })

  it("asks for a day when none is ticked", () => {
    expect(draftCost(0, 5)).toEqual({ text: "Tick the days to draft.", affordable: false })
  })
})

describe("draftedText", () => {
  const outcomes = (...results: DayResult[]): DayOutcome[] =>
    results.map((result, i) => ({ dayId: `d${i + 1}`, dayNumber: i + 1, result }))

  it("points to the drafts when every day worked", () => {
    expect(draftedText(outcomes("drafted", "drafted", "drafted"), null)).toBe(
      "3 days drafted. Look them over, then keep what you like.",
    )
    expect(draftedText(outcomes("drafted"), null)).toBe(
      "1 day drafted. Look it over, then keep what you like.",
    )
  })

  it("says it stopped and what is there", () => {
    expect(draftedText(outcomes("drafted", "drafted"), "cancelled")).toBe(
      "Stopped. 2 days drafted.",
    )
    expect(draftedText([], "cancelled")).toBe("Stopped. No days drafted.")
  })

  it("names the days that could not be drafted", () => {
    expect(draftedText(outcomes("drafted", "drafted", "failed"), null)).toBe(
      "2 days drafted. Day 3 couldn't be drafted.",
    )
    expect(draftedText(outcomes("failed", "failed", "failed"), null)).toBe(
      "No days drafted. Days 1, 2 and 3 couldn't be drafted.",
    )
  })

  it("explains every other way a day can end without a draft", () => {
    expect(draftedText(outcomes("drafted", "nothing-fits"), null)).toBe(
      "1 day drafted. Nothing new fits Day 2.",
    )
    expect(draftedText(outcomes("drafted", "busy"), null)).toBe(
      "1 day drafted. Day 2 is being drafted somewhere else.",
    )
    expect(draftedText(outcomes("drafted", "already"), null)).toBe(
      "1 day drafted. Day 2 already had a draft. Reload the page to see it.",
    )
    expect(draftedText(outcomes("drafted", "bad-theme"), null)).toBe(
      "1 day drafted. The theme for Day 2 couldn't be used. Reword it and try again.",
    )
    expect(draftedText(outcomes("drafted"), "out-of-credits")).toBe(
      "1 day drafted. You're out of AI credits until next month.",
    )
  })
})

describe("keptText", () => {
  it("says which days were added", () => {
    expect(keptText({ kept: [1, 2], failed: [], unlocated: 0, errors: [] })).toBe(
      "Days 1 and 2 added to your plan.",
    )
  })

  it("says what did not save, why, and that the draft is still there", () => {
    expect(
      keptText({
        kept: [1],
        failed: [3],
        unlocated: 0,
        errors: ["You're offline.", "You're offline."],
      }),
    ).toBe(
      "Day 1 added to your plan. Day 3 didn't save, so its draft is still there. You're offline.",
    )
    expect(keptText({ kept: [], failed: [2, 3], unlocated: 0, errors: [] })).toBe(
      "Days 2 and 3 didn't save, so their drafts are still there.",
    )
  })

  it("counts places the map couldn't find", () => {
    expect(keptText({ kept: [1], failed: [], unlocated: 2, errors: [] })).toBe(
      "Day 1 added to your plan. 2 places couldn't be located.",
    )
  })
})
