import { sessionMap } from "../utils/session-map"

export interface ActivitySnapshot {
  /**
   * The activity's row id. Lets the restore update a surviving activity in
   * place: re-creating it would cascade away its comments, votes and
   * participants and unlink its expenses.
   */
  id?: string
  name: string
  placeId: string | null
  type: string
  description: string | null
  lat: number | null
  lng: number | null
  address: string | null
  rating: string | null
  priceLevel: number | null
  openingHours: string[] | null
  photos: string[] | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  costEstimate: string | null
  tags: string[] | null
  sortOrder: number
  notes: string | null
  actualCost: string | null
  source: "user" | "ai" | null
  locked: boolean
}

/** The day's accommodation fields, restored alongside activities. */
export interface AccommodationSnapshot {
  accommodationName: string | null
  accommodationPlaceId: string | null
  accommodationAddress: string | null
  accommodationLat: number | null
  accommodationLng: number | null
}

type ActivityLike = Record<string, unknown>
type DayLike = Partial<AccommodationSnapshot>

/** Project a loaded day row onto the restore endpoint's accommodation schema. */
export function buildAccommodationSnapshot(
  day: DayLike | null | undefined,
): AccommodationSnapshot | undefined {
  if (!day) return undefined
  return {
    accommodationName: day.accommodationName ?? null,
    accommodationPlaceId: day.accommodationPlaceId ?? null,
    accommodationAddress: day.accommodationAddress ?? null,
    accommodationLat: day.accommodationLat ?? null,
    accommodationLng: day.accommodationLng ?? null,
  }
}

/** Project loaded activity rows onto exactly the restore endpoint's schema. */
export function buildDaySnapshot(activities: ActivityLike[]): ActivitySnapshot[] {
  return activities.map((a) => ({
    id: typeof a.id === "string" ? a.id : undefined,
    name: String(a.name ?? ""),
    placeId: (a.placeId as string | null) ?? null,
    type: String(a.type ?? "attraction"),
    description: (a.description as string | null) ?? null,
    lat: (a.lat as number | null) ?? null,
    lng: (a.lng as number | null) ?? null,
    address: (a.address as string | null) ?? null,
    rating: (a.rating as string | null) ?? null,
    priceLevel: (a.priceLevel as number | null) ?? null,
    openingHours: (a.openingHours as string[] | null) ?? null,
    photos: (a.photos as string[] | null) ?? null,
    suggestedTime: (a.suggestedTime as string | null) ?? null,
    estimatedDurationMinutes: (a.estimatedDurationMinutes as number | null) ?? null,
    costEstimate: (a.costEstimate as string | null) ?? null,
    tags: (a.tags as string[] | null) ?? null,
    sortOrder: Number(a.sortOrder ?? 0),
    notes: (a.notes as string | null) ?? null,
    actualCost: (a.actualCost as string | null) ?? null,
    source: (a.source as ActivitySnapshot["source"]) ?? null,
    locked: a.locked === true,
  }))
}

export interface DaySnapshot {
  activities: ActivitySnapshot[]
  accommodation?: AccommodationSnapshot
}

/** The day as it is now, to hand to `remember` once a change to it has been saved. */
export function captureDay(day: DayLike & { activities: ActivityLike[] }): DaySnapshot {
  return {
    activities: buildDaySnapshot(day.activities),
    accommodation: buildAccommodationSnapshot(day),
  }
}

function isConflict(error: unknown): boolean {
  return error instanceof Error && "statusCode" in error && error.statusCode === 409
}

/** Per-day snapshot store + restore call. Snapshots last as long as this tab. */
export function useDayUndo(tripId: string) {
  const snapshots = sessionMap<{ before: DaySnapshot; contentAfter?: string }>(
    `plantrip:undo-days:${tripId}`,
  )

  /** `contentAfter` is the server's token for the day as the change left it. */
  function remember(dayId: string, before: DaySnapshot, contentAfter?: string | null) {
    snapshots.set(dayId, { before, contentAfter: contentAfter ?? undefined })
  }

  /** "changed" means someone edited the day since, and nothing was restored. */
  async function restore(dayId: string): Promise<"restored" | "changed" | "unavailable"> {
    const snap = snapshots.get(dayId)
    if (!snap) return "unavailable"
    try {
      await $fetch(`/api/trips/${tripId}/days/${dayId}/restore`, {
        method: "POST",
        body: { ...snap.before, expectedContent: snap.contentAfter },
      })
    } catch (error: unknown) {
      if (!isConflict(error)) throw error
      snapshots.delete(dayId)
      return "changed"
    }
    snapshots.delete(dayId)
    return "restored"
  }

  return { remember, restore, canRestore: snapshots.has }
}
