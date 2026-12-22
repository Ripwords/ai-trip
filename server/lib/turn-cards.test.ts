import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Proposal } from "./proposals"
import { addTurnCard } from "./turn-cards"

const DAY = "22222222-2222-4222-8222-222222222222"
const OTHER = "66666666-6666-4666-8666-666666666666"
const names = { a: "Senso-ji", b: "Museum", c: "Skytree" }
const base = (id: string, dayId = DAY) => ({ id, dayId, summary: "why", activityNames: names })

const remove = (id: string, ...activityIds: string[]): Proposal => ({
  ...base(id),
  kind: "remove-activities",
  payload: { activityIds },
})
const reschedule = (id: string, ...ids: string[]): Proposal => ({
  ...base(id),
  kind: "reschedule",
  payload: {
    updates: ids.map((activityId) => ({
      activityId,
      suggestedTime: "10:00",
      estimatedDurationMinutes: 60,
    })),
  },
})
const reorder = (id: string, ...orderedActivityIds: string[]): Proposal => ({
  ...base(id),
  kind: "reorder-activities",
  payload: { orderedActivityIds },
})
const move = (id: string, activityId: string): Proposal => ({
  ...base(id),
  kind: "move-activity",
  payload: { activityId, toDayId: OTHER, suggestedTime: "10:00" },
})
const swap = (id: string, activityId: string, placeId: string): Proposal => ({
  ...base(id),
  kind: "swap-activity",
  payload: {
    activityId,
    activity: {
      name: placeId,
      type: "attraction",
      placeId,
      suggestedTime: "10:00",
      estimatedDurationMinutes: 60,
      description: "",
      costEstimate: 0,
      tags: [],
    },
  },
})
const ids = (cards: Proposal[]) => cards.map((c) => c.id)

describe("addTurnCard", () => {
  it("keeps cards that touch different stops", () => {
    const cards = [move("1", "b")]
    assert.equal(addTurnCard(cards, reschedule("2", "a", "c")).ok, true)
    assert.deepEqual(ids(cards), ["1", "2"])
  })

  it("refuses to change a stop another card already takes away, and names it", () => {
    const cards = [remove("1", "a", "b")]
    const result = addTurnCard(cards, move("2", "b"))
    assert.equal(result.ok, false)
    assert.match(result.ok ? "" : result.error, /"Museum"/)
    assert.deepEqual(ids(cards), ["1"])
  })

  it("lets a corrected card of the same kind replace the first", () => {
    const cards = [remove("1", "a", "b")]
    assert.equal(addTurnCard(cards, remove("2", "a")).ok, true)
    assert.deepEqual(ids(cards), ["2"])
  })

  it("drops a new order once new times decide it, whichever came first", () => {
    const first = [reorder("1", "a", "c")]
    assert.equal(addTurnCard(first, reschedule("2", "a", "c")).ok, true)
    assert.deepEqual(ids(first), ["2"])

    const second = [reschedule("1", "a", "c")]
    assert.equal(addTurnCard(second, reorder("2", "a", "b", "c")).ok, false)
    assert.deepEqual(ids(second), ["1"])
  })

  it("keeps two different replacements for one stop, but not the same one twice", () => {
    const cards = [swap("1", "b", "nezu")]
    assert.equal(addTurnCard(cards, swap("2", "b", "edo")).ok, true)
    assert.equal(addTurnCard(cards, swap("3", "b", "nezu")).ok, true)
    assert.deepEqual(ids(cards), ["2", "3"])
  })
})
