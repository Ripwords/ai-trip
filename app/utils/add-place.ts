import type { PlaceResult } from "~/composables/usePlaceSearch"

/** The ideas endpoint takes a missing field but refuses a null one. */
export function ideaFromPlace(place: PlaceResult) {
  const type = place.types?.[0]
  return {
    name: place.name,
    placeId: place.placeId,
    lat: place.lat,
    lng: place.lng,
    ...(place.formattedAddress && { address: place.formattedAddress }),
    ...(type && { type }),
    ...(place.rating != null && { rating: place.rating }),
  }
}

export function stopFromPlace(place: PlaceResult, dayId: string) {
  return {
    itineraryDayId: dayId,
    name: place.name,
    placeId: place.placeId,
    type: place.types?.[0] ?? "attraction",
    ...(place.rating != null && { rating: place.rating }),
  }
}

/** The server moves later stops down to make room; do the same until the refresh lands. */
export function withAddedStop<T extends { id: string; sortOrder: number }>(
  stops: readonly T[],
  added: T,
): T[] {
  return [
    ...stops
      .filter((s) => s.id !== added.id)
      .map((s) => (s.sortOrder >= added.sortOrder ? { ...s, sortOrder: s.sortOrder + 1 } : s)),
    added,
  ].toSorted((a, b) => a.sortOrder - b.sortOrder)
}

interface PlacedDay {
  id: string
  accommodationLat: number | null
  accommodationLng: number | null
  activities: readonly { lat: number | null; lng: number | null }[]
}

export function searchNear(days: readonly PlacedDay[], dayId: string) {
  const open = days.filter((d) => d.id === dayId)
  for (const day of [...open, ...days]) {
    const spots = [{ lat: day.accommodationLat, lng: day.accommodationLng }, ...day.activities]
    for (const { lat, lng } of spots) if (lat != null && lng != null) return { lat, lng }
  }
  return null
}

/** A stop the traveler wrote has no place to find; a lookup would pin a stranger's business. */
export function needsLocation(stop: {
  lat: number | null
  lng: number | null
  source: "user" | "ai" | null
}): boolean {
  return (stop.lat == null || stop.lng == null) && stop.source !== "user"
}
