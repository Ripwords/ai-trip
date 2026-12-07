import { pgTable, uuid, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { encryptedText } from "../custom-types"
import { user } from "./auth-schema"

/**
 * A user's opt-in calendar subscription. No row means the feed is off.
 *
 * The token is held twice: `tokenHash` (sha256) is what the public feed route
 * looks up, so the lookup never needs the secret in the clear, and `token` is
 * an encrypted copy so Settings can show the URL again on another device.
 */
export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    token: encryptedText("token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_calendar_feeds_user_id").on(table.userId),
    uniqueIndex("idx_calendar_feeds_token_hash").on(table.tokenHash),
  ],
)
