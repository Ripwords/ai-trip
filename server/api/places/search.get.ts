import { placeSearchSchema } from "../../utils/schemas"
import { searchPlace } from "../../lib/google-maps"

export default defineEventHandler(async (event) => {
  const { query, lat, lng, tripId } = await getValidatedQuery(event, placeSearchSchema.parse)
  await requireTripVisitor(event, "edit", tripId)

  return searchPlace(query, lat != null && lng != null ? { lat, lng } : undefined)
})
