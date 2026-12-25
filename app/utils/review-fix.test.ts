import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { reviewFix } from "./review-fix"

const base = { dayId: "d2" }

describe("reviewFix for editors", () => {
  it("sets the stay on the day that has no start point", () => {
    assert.deepEqual(reviewFix({ ...base, code: "missing-start-point" }, true), {
      kind: "stay",
      label: "Set accommodation",
      dayId: "d2",
    })
  })

  it("opens the stay on the day that owns it, not the day that starts from it", () => {
    assert.deepEqual(
      reviewFix({ ...base, code: "missing-accommodation-coordinates", stayDayId: "d1" }, true),
      { kind: "stay", label: "Set accommodation", dayId: "d1" },
    )
  })

  it("adds lunch and dinner on the finding's day, even when it names activities", () => {
    assert.deepEqual(reviewFix({ ...base, code: "missing-lunch", activityIds: ["a1"] }, true), {
      kind: "add-activity",
      label: "Add lunch",
      dayId: "d2",
    })
    assert.deepEqual(reviewFix({ ...base, code: "missing-dinner" }, true), {
      kind: "add-activity",
      label: "Add dinner",
      dayId: "d2",
    })
  })

  it("edits the first activity of any other finding", () => {
    assert.deepEqual(
      reviewFix({ ...base, code: "activity-overlap", activityIds: ["a1", "a2"] }, true),
      { kind: "edit-activity", label: "Edit activity", dayId: "d2", activityId: "a1" },
    )
  })

  it("goes to the day when there is nothing more specific", () => {
    assert.deepEqual(reviewFix({ ...base, code: "pace-mismatch", activityIds: [] }, true), {
      kind: "go-to-day",
      label: "Go to day",
      dayId: "d2",
    })
  })

  it("goes to the day for a holiday, since no single stop is wrong", () => {
    for (const code of ["public-holiday", "busy-period"]) {
      assert.deepEqual(reviewFix({ ...base, code, activityIds: ["a1", "a2"] }, true), {
        kind: "go-to-day",
        label: "Go to day",
        dayId: "d2",
      })
    }
  })

  it("offers nothing without a day or an activity", () => {
    assert.equal(reviewFix({ dayId: "", code: "pace-mismatch" }, true), null)
  })
})

describe("reviewFix for viewers", () => {
  it("only ever goes to the day", () => {
    for (const code of ["missing-start-point", "missing-lunch", "activity-overlap"]) {
      assert.deepEqual(reviewFix({ ...base, code, activityIds: ["a1"] }, false), {
        kind: "go-to-day",
        label: "Go to day",
        dayId: "d2",
      })
    }
  })

  it("offers nothing without a day", () => {
    assert.equal(
      reviewFix({ dayId: "", code: "activity-overlap", activityIds: ["a1"] }, false),
      null,
    )
  })
})
