import { eq, sql } from "drizzle-orm"
import { createError } from "h3"
import { db } from "../db"
import { activities, itineraryDays, travelSegments, tripGuestAccess, trips } from "../db/schema"
import { enumerateDates } from "./dates"

/**
 * Copying someone's shared trip into your own account. What is copied is
 * exactly what the shared page already shows: days, places and timings.
 * Notes, real spend, cost estimates, hotels, bookings, members and expenses
 * stay with the original.
 */

type SourceActivity = typeof activities.$inferSelect
type SourceSegment = Pick<
  typeof travelSegments.$inferSelect,
  | "fromActivityId"
  | "toActivityId"
  | "durationSeconds"
  | "distanceMeters"
  | "durationText"
  | "distanceText"
  | "mode"
>

export interface CopySourceDay {
  dayNumber: number
  date: string
  notes: string | null
  activities: Pick<
    SourceActivity,
    | "id"
    | "name"
    | "placeId"
    | "type"
    | "description"
    | "lat"
    | "lng"
    | "address"
    | "rating"
    | "priceLevel"
    | "openingHours"
    | "suggestedTime"
    | "estimatedDurationMinutes"
    | "tags"
    | "sortOrder"
    | "source"
    | "locked"
  >[]
  travelSegments: SourceSegment[]
}

export interface CopiedActivity {
  sourceId: string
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
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  tags: string[] | null
  sortOrder: number
}

export interface TripCopyPlan {
  startDate: string
  endDate: string
  days: {
    dayNumber: number
    date: string
    activities: CopiedActivity[]
    travelSegments: SourceSegment[]
  }[]
}

export function planTripCopy(source: CopySourceDay[], startDate: string): TripCopyPlan {
  if (source.length === 0) {
    throw createError({ statusCode: 400, message: "This trip has no days to copy." })
  }
  const ordered = source.toSorted((a, b) => a.dayNumber - b.dayNumber)
  const last = new Date(`${startDate}T00:00:00Z`)
  last.setUTCDate(last.getUTCDate() + ordered.length - 1)
  const endDate = last.toISOString().slice(0, 10)
  const dates = enumerateDates(startDate, endDate)

  return {
    startDate,
    endDate,
    days: ordered.map((day, i) => ({
      dayNumber: i + 1,
      date: dates[i]!,
      activities: day.activities.map((a) => ({
        sourceId: a.id,
        name: a.name,
        placeId: a.placeId,
        type: a.type,
        description: a.description,
        lat: a.lat,
        lng: a.lng,
        address: a.address,
        rating: a.rating,
        priceLevel: a.priceLevel,
        openingHours: a.openingHours,
        suggestedTime: a.suggestedTime,
        estimatedDurationMinutes: a.estimatedDurationMinutes,
        tags: a.tags,
        sortOrder: a.sortOrder,
        source: a.source,
        locked: a.locked,
      })),
      travelSegments: day.travelSegments.map((s) => ({
        fromActivityId: s.fromActivityId,
        toActivityId: s.toActivityId,
        durationSeconds: s.durationSeconds,
        distanceMeters: s.distanceMeters,
        durationText: s.durationText,
        distanceText: s.distanceText,
        mode: s.mode,
      })),
    })),
  }
}

const MAX_TRIPS = 50

/** Copy the trip behind a live share token into `userId`'s account; returns the new trip id. */
export async function copySharedTrip(
  userId: string,
  token: string,
  startDate: string,
): Promise<string> {
  const source = await db.query.trips.findFirst({
    where: eq(trips.shareToken, token),
    with: { days: { with: { activities: true, travelSegments: true } } },
  })
  if (!source) throw createError({ statusCode: 404, message: "Shared trip not found" })
  if (source.shareExpiresAt && source.shareExpiresAt < new Date()) {
    throw createError({ statusCode: 410, message: "This shared link has expired" })
  }
  const needsCode = await db.$count(tripGuestAccess, eq(tripGuestAccess.tripId, source.id))
  if (needsCode) throw createError({ statusCode: 403, message: "This trip can't be copied" })

  const plan = planTripCopy(source.days, startDate)

  return await db.transaction(async (tx) => {
    // Same per-user lock as trip creation, so the trip cap holds under races.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`trip-create:${userId}`}))`)
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(trips)
      .where(eq(trips.userId, userId))
    if (Number(count) >= MAX_TRIPS) {
      throw createError({
        statusCode: 400,
        message: `Maximum number of trips reached (${MAX_TRIPS})`,
      })
    }

    const [trip] = await tx
      .insert(trips)
      .values({
        userId,
        destination: source.destination,
        name: source.name,
        countryCode: source.countryCode,
        startDate: plan.startDate,
        endDate: plan.endDate,
        currencyCode: source.currencyCode,
        preferences: {},
        copiedFromTripId: source.id,
      })
      .returning({ id: trips.id })

    const days = await tx
      .insert(itineraryDays)
      .values(plan.days.map((d) => ({ tripId: trip!.id, dayNumber: d.dayNumber, date: d.date })))
      .returning({ id: itineraryDays.id, dayNumber: itineraryDays.dayNumber })
    const dayIdByNumber = new Map(days.map((d) => [d.dayNumber, d.id]))

    const activityIdBySource = new Map<string, string>()
    for (const day of plan.days) {
      if (day.activities.length === 0) continue
      const dayId = dayIdByNumber.get(day.dayNumber)!
      const inserted = await tx
        .insert(activities)
        .values(
          day.activities.map(({ sourceId: _sourceId, ...a }) => ({ ...a, itineraryDayId: dayId })),
        )
        .returning({ id: activities.id })
      day.activities.forEach((a, i) => activityIdBySource.set(a.sourceId, inserted[i]!.id))
    }

    const segments = plan.days.flatMap((day) =>
      day.travelSegments.flatMap((s) => {
        const from = activityIdBySource.get(s.fromActivityId)
        const to = activityIdBySource.get(s.toActivityId)
        return from && to
          ? [
              {
                ...s,
                fromActivityId: from,
                toActivityId: to,
                itineraryDayId: dayIdByNumber.get(day.dayNumber)!,
              },
            ]
          : []
      }),
    )
    if (segments.length > 0) await tx.insert(travelSegments).values(segments)

    return trip!.id
  })
}
