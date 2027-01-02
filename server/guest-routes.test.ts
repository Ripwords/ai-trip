import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, it } from "bun:test"

/**
 * Every route refuses guests unless it is listed here with the access it needs.
 * A guest holds no account session, so `requireAuth` already turns them away;
 * these are the only routes that ask `requireTripVisitor` instead.
 */
const GUEST_ROUTES: Record<string, "view" | "edit"> = {
  "trips/[id].get.ts": "view",
  "trips/[id]/activities/[activityId]/comments.get.ts": "view",
  "trips/[id]/activities/[activityId]/votes.get.ts": "view",
  "trips/[id]/checklists/index.get.ts": "view",
  "trips/[id]/day-notes.get.ts": "view",
  "trips/[id]/days/[dayId]/segments.get.ts": "view",
  "trips/[id]/expenses/[expenseId]/attachments/[attachmentId].get.ts": "view",
  "trips/[id]/expenses/[expenseId]/attachments/index.get.ts": "view",
  "trips/[id]/expenses/index.get.ts": "view",
  "trips/[id]/expenses/summary.get.ts": "view",
  "trips/[id]/ideas/index.get.ts": "view",
  "trips/[id]/members/index.get.ts": "view",
  "trips/[id]/participants.get.ts": "view",
  "trips/[id]/reservations/index.get.ts": "view",
  "weather.get.ts": "view",
  "places/search.get.ts": "edit",
  "trips/[id]/activities/[activityId].delete.ts": "edit",
  "trips/[id]/activities/[activityId].put.ts": "edit",
  "trips/[id]/activities/[activityId]/comments.post.ts": "edit",
  "trips/[id]/activities/[activityId]/move.post.ts": "edit",
  "trips/[id]/activities/[activityId]/vote.post.ts": "edit",
  "trips/[id]/activities/index.post.ts": "edit",
  "trips/[id]/activities/removal-impact.get.ts": "edit",
  "trips/[id]/days/[dayId]/reorder.put.ts": "edit",
}

/** Answer without an account on purpose. Anything new here needs a reason. */
const NO_ACCOUNT_NEEDED: Record<string, string> = {
  "auth/[...all].ts": "signing in",
  "calendar/[token].get.ts": "secret address",
  "cron/check-passport-expiry.get.ts": "cron secret",
  "cron/import-visa-data.get.ts": "cron secret",
  "cron/send-reminders.get.ts": "cron secret",
  "mcp.delete.ts": "always 405",
  "mcp.get.ts": "always 405",
  "mcp.post.ts": "OAuth token, which needs an account",
  "places/[placeId]/photo.get.ts": "always 410",
  "recap/shared/[token].get.ts": "published recap",
  "recap/shared/[token]/[image].get.ts": "published recap",
  "shared/[token].get.ts": "checks the code itself",
  "shared/[token]/join.post.ts": "checks the code itself",
  "shared/[token]/photo.get.ts": "always 410",
}

const api = fileURLToPath(new URL("./api", import.meta.url))
const routes = readdirSync(api, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .map((file) => ({ file, source: readFileSync(join(api, file), "utf8") }))

describe("what a guest can reach", () => {
  it("is exactly the listed routes, at the listed access", () => {
    const found = Object.fromEntries(
      routes
        .filter(({ source }) => source.includes("requireTripVisitor"))
        .map(({ file, source }) => [
          file,
          source.match(/await requireTripVisitor\(event, "(\w+)"[,)]/)?.[1],
        ]),
    )
    assert.deepEqual(found, GUEST_ROUTES)
  })

  it("leaves every other route asking for an account", () => {
    const open = routes
      .filter(({ source }) => !/await require(Auth|TripVisitor)\(event/.test(source))
      .map(({ file }) => file)
      .toSorted()
    assert.deepEqual(open, Object.keys(NO_ACCOUNT_NEEDED).toSorted())
  })

  it("checks trip access as well on every trip route", () => {
    // These two check it in the function they hand the user id to.
    const elsewhere = new Set(["trips/[id]/activities/index.post.ts"])
    for (const { file, source } of routes) {
      if (!(file in GUEST_ROUTES) || !file.startsWith("trips/") || elsewhere.has(file)) continue
      assert.match(source, /requireTripAccess\(/, file)
    }
  })

  it("never uses a guest pass outside the two places that check it", () => {
    for (const { file, source } of routes) {
      assert.equal(source.includes("findGuest("), false, file)
      assert.equal(source.includes("findTripPerson("), file === "shared/[token].get.ts", file)
    }
  })
})
