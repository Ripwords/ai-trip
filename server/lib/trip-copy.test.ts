import assert from "node:assert/strict"
import { describe, it } from "bun:test"
import { planTripCopy, type CopySourceDay } from "./trip-copy"

function activity(id: string, sortOrder: number) {
  return {
    id,
    name: `Place ${id}`,
    placeId: `place-${id}`,
    type: "attraction",
    description: "A nice place",
    lat: 35,
    lng: 135,
    address: "1 Street",
    rating: "4.5",
    priceLevel: 2,
    openingHours: ["Mon: 9–5"],
    photos: [],
    suggestedTime: "09:00",
    estimatedDurationMinutes: 60,
    costEstimate: "20.00",
    tags: ["temple"],
    sortOrder,
    notes: "Meet Sam at the gate, door code 4411",
    actualCost: "18.50",
    source: "user" as const,
    locked: true,
  }
}

const source: CopySourceDay[] = [
  {
    dayNumber: 1,
    date: "2026-03-10",
    notes: "Private day note",
    activities: [activity("a1", 0), activity("a2", 1)],
    travelSegments: [
      {
        fromActivityId: "a1",
        toActivityId: "a2",
        durationSeconds: 600,
        distanceMeters: 800,
        durationText: "10 mins",
        distanceText: "0.8 km",
        mode: "walking",
      },
    ],
  },
  {
    dayNumber: 2,
    date: "2026-03-11",
    notes: null,
    activities: [activity("b1", 0)],
    travelSegments: [],
  },
  { dayNumber: 3, date: "2026-03-12", notes: null, activities: [], travelSegments: [] },
]

describe("planTripCopy", () => {
  it("shifts every day onto the chosen start date, keeping the trip length", () => {
    const plan = planTripCopy(source, "2027-01-30")
    assert.equal(plan.startDate, "2027-01-30")
    assert.equal(plan.endDate, "2027-02-01")
    assert.deepEqual(
      plan.days.map((d) => [d.dayNumber, d.date]),
      [
        [1, "2027-01-30"],
        [2, "2027-01-31"],
        [3, "2027-02-01"],
      ],
    )
  })

  it("orders days by day number even if the source arrives out of order", () => {
    const plan = planTripCopy([source[2]!, source[0]!, source[1]!], "2027-01-01")
    assert.deepEqual(
      plan.days.map((d) => d.dayNumber),
      [1, 2, 3],
    )
  })

  it("copies the place and the plan, never notes, real spend or cost estimates", () => {
    const [copied] = planTripCopy(source, "2027-01-30").days[0]!.activities
    assert.deepEqual(copied, {
      sourceId: "a1",
      name: "Place a1",
      placeId: "place-a1",
      type: "attraction",
      description: "A nice place",
      lat: 35,
      lng: 135,
      address: "1 Street",
      rating: "4.5",
      priceLevel: 2,
      openingHours: ["Mon: 9–5"],
      suggestedTime: "09:00",
      estimatedDurationMinutes: 60,
      tags: ["temple"],
      sortOrder: 0,
      source: "user",
      locked: true,
    })
  })

  it("does not carry day notes", () => {
    const plan = planTripCopy(source, "2027-01-30")
    assert.ok(plan.days.every((d) => !("notes" in d)))
  })

  it("keeps travel segments, pointing at the source activity ids for remapping", () => {
    const plan = planTripCopy(source, "2027-01-30")
    assert.deepEqual(plan.days[0]!.travelSegments, source[0]!.travelSegments)
  })

  it("refuses an empty trip", () => {
    assert.throws(() => planTripCopy([], "2027-01-30"))
  })
})
