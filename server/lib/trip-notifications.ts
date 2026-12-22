import { and, eq } from "drizzle-orm"
import { db } from "../db"
import { tripMembers, trips } from "../db/schema"
import { notify } from "./push"

const COMMENT_PREVIEW = 140

async function tripAndOthers(tripId: string, actorId: string) {
  const trip = await db.query.trips.findFirst({
    where: eq(trips.id, tripId),
    columns: { userId: true, name: true, destination: true },
  })
  if (!trip) return null
  const members = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.status, "active")))
  const people = new Set([trip.userId, ...members.map((m) => m.userId)])
  people.delete(actorId)
  return {
    title: trip.name || trip.destination,
    others: [...people].filter((id): id is string => id !== null),
  }
}

async function quietly(work: () => Promise<unknown>) {
  try {
    await work()
  } catch (error) {
    console.error("[push] Trip notification failed:", error)
  }
}

export async function notifyInvited(args: {
  invitedUserId: string | null | undefined
  inviterName: string | null | undefined
  tripId: string
  tripTitle: string
  token: string
}) {
  if (!args.invitedUserId) return
  await notify([args.invitedUserId], "invites", {
    title: `${args.inviterName || "Someone"} invited you to ${args.tripTitle}`,
    body: "Open the invite to join the trip.",
    url: `/invite/${args.token}`,
    tag: `invite:${args.tripId}`,
  })
}

export function notifyJoined(args: { tripId: string; userId: string; name?: string | null }) {
  return quietly(async () => {
    const trip = await tripAndOthers(args.tripId, args.userId)
    if (!trip) return
    await notify(trip.others, "companions", {
      title: `${args.name || "Someone"} joined ${trip.title}`,
      body: "You can plan it together now.",
      url: `/trips/${args.tripId}`,
      tag: `joined:${args.tripId}:${args.userId}`,
    })
  })
}

export function notifyCommented(args: {
  tripId: string
  activityId: string
  activityName: string
  userId: string
  name?: string | null
  text: string
}) {
  return quietly(async () => {
    const trip = await tripAndOthers(args.tripId, args.userId)
    if (!trip) return
    const text = args.text.trim()
    await notify(trip.others, "companions", {
      title: `${args.name || "Someone"} on ${args.activityName}`,
      body: text.length > COMMENT_PREVIEW ? `${text.slice(0, COMMENT_PREVIEW - 1)}…` : text,
      url: `/trips/${args.tripId}`,
      tag: `comment:${args.activityId}`,
    })
  })
}
