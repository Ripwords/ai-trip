import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import type { YearRecap } from "../../../shared/utils/recap"
import { user } from "./auth-schema"

/**
 * A shared year-in-travel recap. The snapshot is frozen at share time so a
 * public page never changes behind the owner's back; sharing the same year
 * again while live replaces it in place. Stopping deletes the row, so a later
 * share gets a new token and a withdrawn link never comes back.
 */
export const recapShares = pgTable(
  "recap_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    token: text("token").notNull(),
    displayName: text("display_name"),
    snapshot: jsonb("snapshot").$type<YearRecap>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("idx_recap_shares_user_year").on(table.userId, table.year),
    uniqueIndex("idx_recap_shares_token").on(table.token),
  ],
)
