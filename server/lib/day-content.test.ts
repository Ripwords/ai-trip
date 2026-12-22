import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { dayContentToken } from "./day-content"

const day = {
  accommodationName: "Hotel",
  accommodationPlaceId: null,
  accommodationAddress: null,
  accommodationLat: null,
  accommodationLng: null,
}
const stop = {
  id: "a",
  name: "Senso-ji",
  placeId: "p",
  type: "attraction",
  description: null,
  lat: 35,
  lng: 139,
  address: null,
  suggestedTime: "10:00",
  estimatedDurationMinutes: 60,
  costEstimate: null,
  tags: [],
  sortOrder: 0,
  notes: null,
  actualCost: null,
  locked: false,
}
const token = (stops: (typeof stop)[], d = day) => dayContentToken(d, stops)

describe("dayContentToken", () => {
  it("is the same for the same plan, whatever order the rows arrive in", () => {
    const other = { ...stop, id: "b", sortOrder: 1 }
    assert.equal(token([stop, other]), token([other, stop]))
  })

  it("changes when a traveler adds, removes, edits, reorders a stop or changes the stay", () => {
    const base = token([stop])
    assert.notEqual(token([]), base)
    assert.notEqual(token([stop, { ...stop, id: "b" }]), base)
    assert.notEqual(token([{ ...stop, suggestedTime: "11:00" }]), base)
    assert.notEqual(token([{ ...stop, sortOrder: 3 }]), base)
    assert.notEqual(token([{ ...stop, locked: true }]), base)
    assert.notEqual(token([stop], { ...day, accommodationName: "Ryokan" }), base)
  })

  it("ignores background bookkeeping, which nobody typed", () => {
    const enriched = { ...stop, lastEnrichAttempt: new Date(), rating: "4.5" }
    assert.equal(token([enriched]), token([stop]))
    assert.equal(
      token([stop], { ...day, stayId: "s", updatedAt: new Date() } as typeof day),
      token([stop]),
    )
  })
})
