import { readShare, renewGuestCode } from "../../../../lib/guest-access"
import { uuidParamsSchema } from "../../../../utils/schemas"

/** A new code, for when the old one reached someone it shouldn't have. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)
  await requireTripAccess(id, session.user.id, "owner")
  await renewGuestCode(id)
  return readShare(id)
})
