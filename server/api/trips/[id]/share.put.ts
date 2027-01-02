import "zod/compile"
import { z } from "zod"
import { GUEST_LEVELS } from "../../../../shared/utils/guest-access"
import { readShare, saveShare } from "../../../lib/guest-access"
import { uuidParamsSchema } from "../../../utils/schemas"

const bodySchema = z.object({
  /** Null lets anyone with the link see the plan. */
  guestLevel: z.enum(GUEST_LEVELS).nullable(),
  expiry: z.enum(["30d", "never"]).optional(),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { id } = await getValidatedRouterParams(event, uuidParamsSchema.parse)
  const choice = await readValidatedBody(event, bodySchema.parse)
  await requireTripAccess(id, session.user.id, "owner")
  await saveShare(id, choice)
  return readShare(id)
})
