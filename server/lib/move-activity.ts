import { asc, eq, inArray } from "drizzle-orm"
import { db } from "../db"
import { activities, itineraryDays } from "../db/schema"
import { planMove, positionByTime } from "./move-stop"
import { assertUnpinned } from "./pins"

/** Same cap as every add path. */
const MAX_ACTIVITIES_PER_DAY = 30

interface MoveActivityArgs {
  activityId: string
  fromDayId: string
  toDayId: string
  /** Absent: the stop is placed by its time. */
  index?: number
  /** Absent: the stop keeps its time. */
  suggestedTime?: string | null
  /** The assistant may not move a pinned stop. A traveler dragging one may. */
  refusePinned?: boolean
}

/** Moves the row itself, so votes, comments, participants and expenses stay on it. */
export function moveActivity(
  args: MoveActivityArgs,
): Promise<{ fromIndex: number; fromTime: string | null }> {
  const { activityId, fromDayId, toDayId, suggestedTime } = args
  const dayIds = [...new Set([fromDayId, toDayId])]
  return db.transaction(async (tx) => {
    // In id order, so two moves in opposite directions cannot deadlock.
    await tx
      .select({ id: itineraryDays.id })
      .from(itineraryDays)
      .where(inArray(itineraryDays.id, dayIds))
      .orderBy(asc(itineraryDays.id))
      .for("update")

    const stops = await tx.query.activities.findMany({
      where: inArray(activities.itineraryDayId, dayIds),
      orderBy: [asc(activities.sortOrder)],
    })
    const from = stops.filter((s) => s.itineraryDayId === fromDayId)
    const moving = from.find((s) => s.id === activityId)
    if (!moving) {
      throw createError({ statusCode: 409, message: "This stop was just moved or deleted" })
    }
    if (args.refusePinned) assertUnpinned(from, [activityId])
    const to = stops.filter((s) => s.itineraryDayId === toDayId && s.id !== activityId)
    if (fromDayId !== toDayId && to.length >= MAX_ACTIVITIES_PER_DAY) {
      throw createError({
        statusCode: 400,
        message: `That day already has ${MAX_ACTIVITIES_PER_DAY} stops, which is the most a day can hold`,
      })
    }

    const index =
      args.index ?? (suggestedTime === undefined ? undefined : positionByTime(to, suggestedTime))
    const plan = planMove(from, to, activityId, index)
    if (fromDayId !== toDayId) {
      for (const [sortOrder, stopId] of plan.fromOrder.entries()) {
        await tx.update(activities).set({ sortOrder }).where(eq(activities.id, stopId))
      }
    }
    for (const [sortOrder, stopId] of plan.toOrder.entries()) {
      await tx
        .update(activities)
        .set(
          stopId === activityId
            ? {
                sortOrder,
                itineraryDayId: toDayId,
                ...(suggestedTime === undefined ? {} : { suggestedTime }),
              }
            : { sortOrder },
        )
        .where(eq(activities.id, stopId))
    }
    return { fromIndex: plan.fromIndex, fromTime: moving.suggestedTime }
  })
}
