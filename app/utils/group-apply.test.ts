import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { groupApplyText } from "./group-apply"

const WHY = "Couldn't find that place on Google Maps."

describe("groupApplyText", () => {
  it("names the days that changed", () => {
    assert.equal(
      groupApplyText({ applied: 2, total: 2, dayNames: "Day 1, Day 4", unlocated: 0, errors: [] }),
      "Applied across Day 1, Day 4.",
    )
  })

  it("says why nothing changed, once however many cards failed", () => {
    assert.equal(
      groupApplyText({ applied: 0, total: 2, dayNames: "", unlocated: 0, errors: [WHY, WHY] }),
      `Nothing was changed. ${WHY}`,
    )
  })

  it("says what changed, what didn't and why", () => {
    assert.equal(
      groupApplyText({ applied: 1, total: 2, dayNames: "Day 1", unlocated: 0, errors: [WHY] }),
      `Applied 1 of 2 changes (Day 1). ${WHY}`,
    )
  })

  it("counts places that couldn't be located", () => {
    const base = { applied: 1, total: 1, dayNames: "Day 1", errors: [] }
    assert.equal(
      groupApplyText({ ...base, unlocated: 1 }),
      "Applied across Day 1. 1 place couldn't be located.",
    )
    assert.equal(
      groupApplyText({ ...base, unlocated: 2 }),
      "Applied across Day 1. 2 places couldn't be located.",
    )
  })
})
