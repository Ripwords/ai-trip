import { createHash } from "node:crypto"
import { eq } from "drizzle-orm"
import type { activities, itineraryDays } from "../db/schema"
import { itineraryDays as days } from "../db/schema"
import type { DbOrTx } from "./expense-cap"

const STOP_FIELDS = [
  "id",
  "name",
  "placeId",
  "type",
  "description",
  "lat",
  "lng",
  "address",
  "suggestedTime",
  "estimatedDurationMinutes",
  "costEstimate",
  "tags",
  "sortOrder",
  "notes",
  "actualCost",
  "locked",
] as const satisfies readonly (keyof typeof activities.$inferSelect)[]

const STAY_FIELDS = [
  "accommodationName",
  "accommodationPlaceId",
  "accommodationAddress",
  "accommodationLat",
  "accommodationLng",
] as const satisfies readonly (keyof typeof itineraryDays.$inferSelect)[]

type StopContent = Pick<typeof activities.$inferSelect, (typeof STOP_FIELDS)[number]>
type StayContent = Pick<typeof itineraryDays.$inferSelect, (typeof STAY_FIELDS)[number]>

/**
 * Identifies what an Undo would overwrite: the day's stops and stay.
 *
 * Not `updated_at`: background place lookups and stay bookkeeping bump that
 * too, and Undo would be refused although nobody had edited the day.
 */
export function dayContentToken(day: StayContent, stops: readonly StopContent[]): string {
  const content = [
    STAY_FIELDS.map((f) => day[f]),
    stops.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map((stop) => STOP_FIELDS.map((f) => stop[f])),
  ]
  return createHash("sha256").update(JSON.stringify(content)).digest("hex")
}

export async function readDayContentToken(dayId: string, tx: DbOrTx): Promise<string | null> {
  const day = await tx.query.itineraryDays.findFirst({
    where: eq(days.id, dayId),
    with: { activities: true },
  })
  return day ? dayContentToken(day, day.activities) : null
}
