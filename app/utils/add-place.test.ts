import { describe, expect, it } from "bun:test"
import { addActivitySchema, createIdeaSchema } from "../../server/utils/schemas"
import { ideaFromPlace, needsLocation, searchNear, stopFromPlace, withAddedStop } from "./add-place"

const DAY = "11111111-1111-4111-8111-111111111111"
const bare = { name: "Senso-ji", placeId: "p1", lat: 35.7, lng: 139.8 }

describe("adding a found place", () => {
  it("saves a place with few details as an idea the server accepts", () => {
    expect(createIdeaSchema.parse(ideaFromPlace(bare))).toEqual(bare)
    expect(
      createIdeaSchema.parse(
        ideaFromPlace({ ...bare, formattedAddress: "Asakusa", types: ["temple"], rating: 4.5 }),
      ),
    ).toEqual({ ...bare, address: "Asakusa", type: "temple", rating: 4.5 })
  })

  it("adds a place to a day, leaving its location for the server to look up", () => {
    expect(addActivitySchema.parse(stopFromPlace(bare, DAY))).toEqual({
      itineraryDayId: DAY,
      name: "Senso-ji",
      placeId: "p1",
      type: "attraction",
    })
  })

  it("shows a timed stop where the server put it, with later stops moved down", () => {
    const day = [
      { id: "breakfast", sortOrder: 0 },
      { id: "dinner", sortOrder: 4 },
    ]
    expect(withAddedStop(day, { id: "lunch", sortOrder: 4 }).map((s) => s.id)).toEqual([
      "breakfast",
      "lunch",
      "dinner",
    ])
    expect(withAddedStop(day, { id: "bar", sortOrder: 5 }).map((s) => s.id)).toEqual([
      "breakfast",
      "dinner",
      "bar",
    ])
  })

  it("searches near the day's stay, then its stops, then anywhere on the trip", () => {
    const stop = { lat: 35.7, lng: 139.8 }
    const empty = { id: "empty", accommodationLat: null, accommodationLng: null, activities: [] }
    const visits = { ...empty, id: "visits", activities: [{ lat: null, lng: null }, stop] }
    const stay = { ...visits, id: "stay", accommodationLat: 34, accommodationLng: 135 }
    expect(searchNear([empty, visits, stay], "stay")).toEqual({ lat: 34, lng: 135 })
    expect(searchNear([empty, visits, stay], "visits")).toEqual(stop)
    expect(searchNear([empty, visits], "empty")).toEqual(stop)
    expect(searchNear([empty], "empty")).toBeNull()
  })
})

describe("needsLocation", () => {
  const nowhere = { lat: null, lng: null }
  it("asks for a lookup when a suggested stop has no location", () => {
    expect(needsLocation({ ...nowhere, source: null })).toBe(true)
    expect(needsLocation({ lat: 1, lng: 2, source: null })).toBe(false)
  })
  it("leaves a stop the traveler wrote alone: a lookup would pin a stranger's business", () => {
    expect(needsLocation({ ...nowhere, source: "user" })).toBe(false)
  })
})
