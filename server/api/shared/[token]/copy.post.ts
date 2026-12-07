import "zod/compile"
import { z } from "zod"
import { copySharedTrip } from "../../../lib/trip-copy"

const paramsSchema = z.object({ token: z.string().uuid() })
const bodySchema = z.object({ startDate: z.string().date() })

/** Copy a shared trip into the signed-in user's account, starting on their chosen date. */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const { token } = await getValidatedRouterParams(event, (p) =>
    parseParamsOrFail(p, paramsSchema.parse, "That share link isn't valid."),
  )
  const { startDate } = await readValidatedBody(event, bodySchema.parse)
  const tripId = await copySharedTrip(session.user.id, token, startDate)
  return { tripId }
})
