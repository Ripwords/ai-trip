import { stopSharing } from "../../../lib/guest-access"
import { uuidParamsSchema } from "../../../utils/schemas"

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)
  await requireTripAccess(id, session.user.id, "owner")
  await stopSharing(id)
  return { success: true }
})
