import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Proposal } from "./discuss-sse"
import { proposalRowKeys, trimProposal } from "./proposal-rows"

const base = { id: "p", dayId: "d", summary: "why" }
const add: Proposal = {
  ...base,
  kind: "add-activities",
  payload: { activities: [{ name: "Ramen" }, { name: "Garden" }, { name: "Bar" }] },
}
const remove: Proposal = {
  ...base,
  kind: "remove-activities",
  payload: { activityIds: ["a", "b"] },
}
const reschedule: Proposal = {
  ...base,
  kind: "reschedule",
  payload: {
    updates: [
      { activityId: "a", suggestedTime: "10:00", estimatedDurationMinutes: 60 },
      { activityId: "b", suggestedTime: "12:00", estimatedDurationMinutes: 60 },
    ],
  },
}
const joined: Proposal[] = [
  { ...base, kind: "reorder-activities", payload: { orderedActivityIds: ["a", "b"] } },
  { ...base, kind: "optimize-route", payload: { orderedActivityIds: ["a", "b"] } },
  { ...base, kind: "swap-activity", payload: { activityId: "a", activity: { name: "Ramen" } } },
  {
    ...base,
    kind: "move-activity",
    payload: { activityId: "a", toDayId: "d2", suggestedTime: "10:00" },
  },
  { ...base, kind: "remember", payload: { text: "Vegetarian" } },
]

describe("proposalRowKeys", () => {
  it("names each independent row", () => {
    assert.deepEqual(proposalRowKeys(add), ["0", "1", "2"])
    assert.deepEqual(proposalRowKeys(remove), ["a", "b"])
    assert.deepEqual(proposalRowKeys(reschedule), ["a", "b"])
  })
  it("has none for one joined change", () => {
    for (const p of joined) assert.deepEqual(proposalRowKeys(p), [], p.kind)
  })
})

describe("trimProposal", () => {
  it("keeps only the ticked rows", () => {
    const added = trimProposal(add, ["0", "2"])
    assert.deepEqual(added?.payload, { activities: [{ name: "Ramen" }, { name: "Bar" }] })
    assert.deepEqual(trimProposal(remove, ["b"])?.payload, { activityIds: ["b"] })
    const timed = trimProposal(reschedule, ["b"])
    assert.ok(timed?.kind === "reschedule")
    assert.deepEqual(
      timed.payload.updates.map((u) => u.activityId),
      ["b"],
    )
  })
  it("is null when nothing is ticked, or only rows it does not have", () => {
    for (const p of [add, remove, reschedule]) {
      assert.equal(trimProposal(p, []), null)
      assert.equal(trimProposal(p, ["nope"]), null)
    }
  })
  it("leaves a joined change whole", () => {
    for (const p of joined) assert.equal(trimProposal(p, []), p)
  })
})
