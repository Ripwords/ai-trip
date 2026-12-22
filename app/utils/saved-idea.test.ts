import { describe, expect, it } from "bun:test"
import { createIdeaSchema } from "../../server/utils/schemas"
import { ideaBody, type SavedIdea } from "./saved-idea"

const idea: SavedIdea = {
  id: "i1",
  name: "Ameyoko",
  type: "shopping",
  description: "Street market",
  address: "4 Ueno, Taito",
  lat: 35.71,
  lng: 139.77,
  placeId: "g1",
  rating: "4.2",
  priceLevel: 2,
  photos: [],
  notes: "Go hungry",
}

describe("ideaBody", () => {
  it("keeps everything a deleted idea held, in a form the server accepts", () => {
    expect(createIdeaSchema.parse(ideaBody(idea))).toEqual({
      name: "Ameyoko",
      type: "shopping",
      description: "Street market",
      address: "4 Ueno, Taito",
      lat: 35.71,
      lng: 139.77,
      placeId: "g1",
      rating: 4.2,
      priceLevel: 2,
      photos: [],
      notes: "Go hungry",
    })
  })

  it("leaves out what the idea never had", () => {
    const bare = ideaBody({
      ...idea,
      type: null,
      description: null,
      address: null,
      lat: null,
      lng: null,
      placeId: null,
      rating: null,
      priceLevel: null,
      photos: null,
      notes: null,
    })
    expect(createIdeaSchema.parse(bare)).toEqual({ name: "Ameyoko" })
  })

  it("keeps a coordinate of zero", () => {
    expect(ideaBody({ ...idea, lat: 0, lng: 0 })).toMatchObject({ lat: 0, lng: 0 })
  })
})
