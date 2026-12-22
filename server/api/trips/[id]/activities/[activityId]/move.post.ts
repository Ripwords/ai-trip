import { asc, eq, inArray } from "drizzle-orm"
import { db } from "../../../../../db"
import { activities, itineraryDays } from "../../../../../db/schema"
import { planMove } from "../../../../../lib/move-stop"
import { computeAndSaveSegments } from "../../../../../lib/segments"
import { activityIdParamsSchema, moveActivitySchema } from "../../../../../utils/schemas"

/** Same cap as every add path. */
const MAX_ACTIVITIES_PER_DAY = 30

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id, activityId } = await getValidatedRouterParams(event, activityIdParamsSchema.parse)
  const body = await readValidatedBody(event, moveActivitySchema.parse)

  await requireTripAccess(id, session.user.id, ["owner", "editor"])

  const activity = await db.query.activities.findFirst({
    where: eq(activities.id, activityId),
    with: { day: true },
  })
  if (!activity || activity.day.tripId !== id) {
    throw createError({ statusCode: 404, message: "Activity not found" })
  }

  const tripDays = await db.query.itineraryDays.findMany({ where: eq(itineraryDays.tripId, id) })
  const toDay = tripDays.find((d) => d.id === body.itineraryDayId)
  if (!toDay) {
    throw createError({ statusCode: 404, message: "Day not found" })
  }

  const fromDayId = activity.itineraryDayId
  const toDayId = toDay.id
  const dayIds = [...new Set([fromDayId, toDayId])]

  // The row itself moves, so votes, comments, participants and expenses stay on it.
  const fromIndex = await db.transaction(async (tx) => {
    // In id order, so two moves in opposite directions cannot deadlock.
    await tx
      .select({ id: itineraryDays.id })
      .from(itineraryDays)
      .where(inArray(itineraryDays.id, dayIds))
      .orderBy(asc(itineraryDays.id))
      .for("update")

    const stops = await tx.query.activities.findMany({
      where: inArray(activities.itineraryDayId, dayIds),
      orderBy: [asc(activities.sortOrder), asc(activities.createdAt)],
    })
    const from = stops.filter((s) => s.itineraryDayId === fromDayId)
    if (!from.some((s) => s.id === activityId)) {
      throw createError({ statusCode: 409, message: "This stop was just moved or deleted" })
    }
    const to = stops.filter((s) => s.itineraryDayId === toDayId && s.id !== activityId)
    if (fromDayId !== toDayId && to.length >= MAX_ACTIVITIES_PER_DAY) {
      throw createError({
        statusCode: 400,
        message: `That day already has ${MAX_ACTIVITIES_PER_DAY} stops, which is the most a day can hold`,
      })
    }

    const plan = planMove(from, to, activityId, body.index)
    if (fromDayId !== toDayId) {
      for (const [sortOrder, stopId] of plan.fromOrder.entries()) {
        await tx.update(activities).set({ sortOrder }).where(eq(activities.id, stopId))
      }
    }
    for (const [sortOrder, stopId] of plan.toOrder.entries()) {
      await tx
        .update(activities)
        .set(stopId === activityId ? { sortOrder, itineraryDayId: toDayId } : { sortOrder })
        .where(eq(activities.id, stopId))
    }
    return plan.fromIndex
  })

  // The move is saved by now: a failed travel lookup must not read as a failed move.
  await Promise.all(
    dayIds.map((dayId) =>
      computeAndSaveSegments(dayId).catch((e: unknown) =>
        console.error("Failed to recompute segments after a move:", e),
      ),
    ),
  )

  await logTripAction({
    tripId: id,
    userId: session.user.id,
    action: "activity_moved",
    description:
      fromDayId === toDayId
        ? `Moved ${activity.name}`
        : `Moved ${activity.name} from day ${activity.day.dayNumber} to day ${toDay.dayNumber}`,
  })

  return { fromDayId, fromIndex, toDayId }
})
