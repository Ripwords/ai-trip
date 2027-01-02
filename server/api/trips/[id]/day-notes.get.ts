import { loadDayNotes } from "../../../lib/day-notes"
import { getTripWithRelations } from "../../../lib/trips"
import { uuidParamsSchema } from "../../../utils/schemas"

/** Public holidays and busy periods on the trip's days. */
export default defineEventHandler(async (event) => {
  const session = await requireTripVisitor(event, "view")
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)

  await requireTripAccess(id, session.user.id)

  const trip = await getTripWithRelations(id)
  if (!trip) throw createError({ statusCode: 404, message: "Trip not found" })

  return loadDayNotes(trip)
})
