import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"
import { db } from "../../../../db"
import { activities, itineraryDays } from "../../../../db/schema"
import { computeAndSaveSegments } from "../../../../lib/segments"
import { uuidParamsSchema } from "../../../../utils/schemas"

const removeAddedSchema = z.object({
  activityIds: z.array(z.string().uuid()).min(1).max(500),
})

/**
 * Undo for Fill and Generate: removes exactly the stops they added. Safe to
 * repeat, and ids that are gone or belong to another trip are ignored.
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)
  const { activityIds } = await readValidatedBody(event, removeAddedSchema.parse)

  await requireTripAccess(id, session.user.id, ["owner", "editor"])

  // Access was proven for this trip only, so the ids are narrowed to its days.
  const days = await db.query.itineraryDays.findMany({
    where: eq(itineraryDays.tripId, id),
    columns: { id: true },
    with: { activities: { columns: { id: true } } },
  })
  const requested = new Set(activityIds)
  const ownIds = days.flatMap((d) => d.activities.map((a) => a.id)).filter((a) => requested.has(a))
  if (ownIds.length === 0) return { removed: 0 }

  const removed = await db
    .delete(activities)
    .where(
      and(
        inArray(activities.id, ownIds),
        inArray(
          activities.itineraryDayId,
          days.map((d) => d.id),
        ),
      ),
    )
    .returning({ id: activities.id, dayId: activities.itineraryDayId })
  if (removed.length === 0) return { removed: 0 }

  await Promise.all([...new Set(removed.map((a) => a.dayId))].map((d) => computeAndSaveSegments(d)))

  await logTripAction({
    tripId: id,
    userId: session.user.id,
    action: "activities_removed",
    description: `Undid AI additions: removed ${removed.length} stop${removed.length === 1 ? "" : "s"}`,
  })

  return { removed: removed.length }
})
