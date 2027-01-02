import { sql } from "drizzle-orm"
import { check, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import type { GuestLevel } from "../../../shared/utils/guest-access"
import { encryptedText } from "../custom-types"
import { trips } from "./trips"

/**
 * What people who open the share link with a code may do. No row means the link,
 * if there is one, is open to anyone and shows the plan only.
 *
 * Kept off `trips` on purpose: trip rows are returned to members whole.
 */
export const tripGuestAccess = pgTable(
  "trip_guest_access",
  {
    tripId: uuid("trip_id")
      .primaryKey()
      .references(() => trips.id, { onDelete: "cascade" }),
    level: text("level").notNull().$type<GuestLevel>(),
    code: encryptedText("code").notNull(),
  },
  (table) => [check("trip_guest_access_level", sql`${table.level} in ('plan', 'view', 'edit')`)],
)

/** Codes tried, counted per window. `bucket` is a hashed address, or `trip` for all of them. */
export const tripCodeAttempts = pgTable(
  "trip_code_attempts",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    bucket: text("bucket").notNull(),
    attempts: integer("attempts").notNull(),
    resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.tripId, table.bucket] })],
)
