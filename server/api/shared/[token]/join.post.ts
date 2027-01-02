import "zod/compile"
import { z } from "zod"
import { GUEST_CODE_LENGTH, normalizeGuestCode } from "../../../../shared/utils/guest-access"
import { joinAsGuest } from "../../../lib/guest-access"
import { notifyJoined } from "../../../lib/trip-notifications"
import { giveGuestPass } from "../../../utils/guest-visitor"

const paramsSchema = z.object({ token: z.string().uuid() })
const bodySchema = z.object({
  name: z
    .string()
    .transform((name) => name.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim())
    .pipe(z.string().min(1).max(40)),
  code: z.string().max(40).transform(normalizeGuestCode),
})

const WRONG = "That code doesn't match. Check it with the person who sent you the link."

const PROBLEMS = {
  wrong: { statusCode: 403, message: WRONG },
  locked: { statusCode: 429, message: "Too many tries. Wait a while, then try again." },
  full: {
    statusCode: 409,
    message: "This trip has as many guests as it can take. Ask the person who sent you the link.",
  },
} as const

/** Join a trip as a guest. The code is the only thing that gets anyone in. */
export default defineEventHandler(async (event) => {
  const { token } = await getValidatedRouterParams(event, (params) =>
    parseParamsOrFail(params, paramsSchema.parse, "That share link isn't valid."),
  )
  const { name, code } = await readValidatedBody(event, bodySchema.parse)
  if (code.length !== GUEST_CODE_LENGTH) throw createError(PROBLEMS.wrong)

  // Vercel sets the first itself, so a visitor can't choose it. The second is for local use.
  const address =
    getRequestHeader(event, "x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    getRequestIP(event) ||
    "unknown"
  const joined = await joinAsGuest({ shareToken: token, name, code, address })
  if (!joined.ok) throw createError(PROBLEMS[joined.reason])

  giveGuestPass(event, { tripId: joined.tripId, token: joined.token, shareToken: token })
  setResponseHeader(event, "Cache-Control", "private, no-store")
  await notifyJoined({ tripId: joined.tripId, userId: joined.userId, name })
  return { openTripId: joined.level === "plan" ? null : joined.tripId }
})
