import { eq, inArray } from "drizzle-orm"
import { z } from "zod"
import { db } from "../../../../db"
import { activityComments, activityVotes, expenses, itineraryDays } from "../../../../db/schema"
import { uuidParamsSchema } from "../../../../utils/schemas"

const querySchema = z.object({
  ids: z
    .string()
    .transform((ids) => ids.split(","))
    .pipe(z.array(z.string().uuid()).min(1).max(50)),
})

/** What removing these stops would take with them that Undo cannot bring back. */
export default defineEventHandler(async (event) => {
  const session = await requireTripVisitor(event, "edit")
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)
  const { ids } = await getValidatedQuery(event, querySchema.parse)

  await requireTripAccess(id, session.user.id, ["owner", "editor"])

  const days = await db.query.itineraryDays.findMany({
    where: eq(itineraryDays.tripId, id),
    columns: { id: true },
    with: { activities: { columns: { id: true } } },
  })
  const requested = new Set(ids)
  const ownIds = days.flatMap((d) => d.activities.map((a) => a.id)).filter((a) => requested.has(a))
  if (ownIds.length === 0) return { comments: 0, votes: 0, expenses: 0 }

  const [comments, votes, linkedExpenses] = await Promise.all([
    db.$count(activityComments, inArray(activityComments.activityId, ownIds)),
    db.$count(activityVotes, inArray(activityVotes.activityId, ownIds)),
    db.$count(expenses, inArray(expenses.activityId, ownIds)),
  ])
  return { comments, votes, expenses: linkedExpenses }
})
