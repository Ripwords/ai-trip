import "zod/compile"
import { createHash } from "crypto"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "../../db"
import { tripMembers } from "../../db/schema"
import { joinedMember } from "../../lib/trip-members"
import { notifyJoined } from "../../lib/trip-notifications"

const paramsSchema = z.object({
  token: z.string().uuid(),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  // The token comes from a link the user may have truncated when copying, so a
  // malformed one is an ordinary occurrence and must read as a sentence, not as
  // a Zod issue array. See server/utils/friendly-error.ts.
  const { token } = await getValidatedRouterParams(event, (params) =>
    parseParamsOrFail(
      params,
      paramsSchema.parse,
      "That invite link isn't valid. Ask for a fresh one, or check you copied the whole link.",
    ),
  )

  // Hash the incoming token to match the stored hash
  const hashedToken = createHash("sha256").update(token).digest("hex")

  // Find the invite
  const invite = await db.query.tripMembers.findFirst({
    where: eq(tripMembers.inviteToken, hashedToken),
  })

  // Signing in accepts pending invites on its own (see the session hook in
  // `auth.ts`), so by the time this runs the invite may already be theirs.
  if (invite?.status === "active" && invite.userId === session.user.id) {
    return { success: true, tripId: invite.tripId, message: "Already accepted" }
  }

  if (!invite || invite.status === "active") {
    throw createError({
      statusCode: 410,
      message:
        "This invite has already been used or was withdrawn. Ask the person who sent it for a new one.",
    })
  }

  // Check expiration
  if (invite.expiresAt && new Date() > invite.expiresAt) {
    await db.update(tripMembers).set({ status: "expired" }).where(eq(tripMembers.id, invite.id))
    throw createError({
      statusCode: 410,
      message: "This invite has expired. Ask the person who sent it for a new one.",
    })
  }

  // Check email matches (if the invite has a specific email)
  if (
    invite.invitedEmail &&
    invite.invitedEmail.toLowerCase() !== session.user.email.toLowerCase()
  ) {
    throw createError({
      statusCode: 403,
      message: `You're signed in as ${session.user.email}, but this invite was sent to a different email address.`,
    })
  }

  // Accept the invite
  await db
    .update(tripMembers)
    .set(joinedMember(session.user.id))
    .where(eq(tripMembers.id, invite.id))

  await logTripAction({
    tripId: invite.tripId,
    userId: session.user.id,
    action: "member_joined",
    description: `${session.user.name || session.user.email} joined the trip`,
  })
  await notifyJoined({
    tripId: invite.tripId,
    userId: session.user.id,
    name: session.user.name,
  })

  return { success: true, tripId: invite.tripId }
})
