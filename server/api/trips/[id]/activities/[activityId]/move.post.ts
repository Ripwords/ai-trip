import { eq } from "drizzle-orm"
import { db } from "../../../../../db"
import { activities, itineraryDays } from "../../../../../db/schema"
import { moveActivity } from "../../../../../lib/move-activity"
import { computeAndSaveSegments } from "../../../../../lib/segments"
import { activityIdParamsSchema, moveActivitySchema } from "../../../../../utils/schemas"

export default defineEventHandler(async (event) => {
  const session = await requireTripVisitor(event, "edit")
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

  const { fromIndex } = await moveActivity({
    activityId,
    fromDayId,
    toDayId,
    index: body.index,
    suggestedTime: body.suggestedTime,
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
