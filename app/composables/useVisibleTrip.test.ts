import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ref, shallowRef } from "vue"
import { useVisibleTrip } from "./useVisibleTrip"

function setup(held: string[] = []) {
  const loaded = shallowRef<
    | {
        tripNotes?: string
        days: { id: string; notes: string | null; activities: { id: string }[] }[]
      }
    | undefined
  >({
    days: [
      { id: "d1", notes: null, activities: [{ id: "a" }, { id: "b" }] },
      { id: "d2", notes: null, activities: [] },
    ],
  })
  const heldIds = ref<ReadonlySet<string>>(new Set(held))
  return { loaded, heldIds, ...useVisibleTrip(loaded, heldIds) }
}

describe("useVisibleTrip", () => {
  it("hides a stop whose delete is held, and shows it again after Undo", () => {
    const { trip, heldIds } = setup(["a"])
    assert.deepEqual(trip.value?.days[0]?.activities, [{ id: "b" }])
    heldIds.value = new Set()
    assert.deepEqual(trip.value?.days[0]?.activities, [{ id: "a" }, { id: "b" }])
  })

  it("keeps a day note saved while a delete is held", () => {
    const { trip, editDay } = setup(["a"])
    editDay("d1", () => ({ notes: "Bring cash" }))
    assert.equal(trip.value?.days[0]?.notes, "Bring cash")
  })

  it("keeps a stop added while a delete is held, without bringing the deleted one back", () => {
    const { trip, loaded, editDay } = setup(["a"])
    editDay("d1", (day) => ({ activities: [...day.activities, { id: "c" }] }))
    assert.deepEqual(trip.value?.days[0]?.activities, [{ id: "b" }, { id: "c" }])
    // The held stop is still in the loaded trip, so Undo can show it again.
    assert.deepEqual(loaded.value?.days[0]?.activities, [{ id: "a" }, { id: "b" }, { id: "c" }])
  })

  it("keeps a change to the trip itself made while a delete is held", () => {
    const { trip, loaded, editTrip } = setup(["a"])
    const before = loaded.value
    editTrip({ tripNotes: "Bring cash" })
    assert.equal(trip.value?.tripNotes, "Bring cash")
    assert.notEqual(loaded.value, before, "the page only redraws for a new trip object")
    assert.equal(loaded.value?.days[0]?.activities.length, 2)
  })

  it("leaves other days and an unloaded trip alone", () => {
    const { trip, loaded, editDay } = setup()
    editDay("d2", () => ({ notes: "x" }))
    assert.equal(trip.value?.days[0]?.notes, null)
    loaded.value = undefined
    editDay("d2", () => ({ notes: "y" }))
    assert.equal(trip.value, undefined)
  })
})
