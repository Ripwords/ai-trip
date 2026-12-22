import { eq } from "drizzle-orm"
import { activities } from "../db/schema"
import type { DbTx } from "./expense-cap"

interface PinnableStop {
  id: string
  name: string
  locked: boolean
}

export function pinnedMessage(names: string[]): string {
  if (names.length === 1) return `${names[0]} is pinned. Unpin it to make this change.`
  const list = `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
  return `${list} are pinned. Unpin them to make this change.`
}

/** The pinned stops among `ids`, by name. */
export function pinnedNames(stops: readonly PinnableStop[], ids: readonly string[]): string[] {
  return stops.filter((s) => s.locked && ids.includes(s.id)).map((s) => s.name)
}

export function assertUnpinned(stops: readonly PinnableStop[], ids: readonly string[]): void {
  const names = pinnedNames(stops, ids)
  if (names.length > 0) throw createError({ statusCode: 409, message: pinnedMessage(names) })
}

/** Locks the day's stops, so one pinned after the card was drawn stays put. */
export function lockDayStops(tx: DbTx, dayId: string): Promise<PinnableStop[]> {
  return tx
    .select({ id: activities.id, name: activities.name, locked: activities.locked })
    .from(activities)
    .where(eq(activities.itineraryDayId, dayId))
    .for("update")
}
