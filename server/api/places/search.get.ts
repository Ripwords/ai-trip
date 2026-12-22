import { placeSearchSchema } from "../../utils/schemas"
import { searchPlace } from "../../lib/google-maps"

export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const { query, lat, lng } = await getValidatedQuery(event, placeSearchSchema.parse)

  return searchPlace(query, lat != null && lng != null ? { lat, lng } : undefined)
})
