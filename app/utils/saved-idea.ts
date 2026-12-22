/** A place kept for later, as the ideas endpoint returns it. */
export interface SavedIdea {
  id: string
  name: string
  type: string | null
  description: string | null
  address: string | null
  lat: number | null
  lng: number | null
  placeId: string | null
  rating: string | null
  priceLevel: number | null
  photos: string[] | null
  notes: string | null
}

/** The request that saves this idea again, for Undo. */
export function ideaBody(idea: SavedIdea) {
  return {
    name: idea.name,
    type: idea.type ?? undefined,
    description: idea.description ?? undefined,
    address: idea.address ?? undefined,
    lat: idea.lat ?? undefined,
    lng: idea.lng ?? undefined,
    placeId: idea.placeId ?? undefined,
    rating: idea.rating == null ? undefined : Number(idea.rating),
    priceLevel: idea.priceLevel ?? undefined,
    photos: idea.photos ?? undefined,
    notes: idea.notes ?? undefined,
  }
}
