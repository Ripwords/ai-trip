/**
 * Route-level coverage for `POST /api/invites/:token`.
 *
 * Signing in accepts every pending invite for that address before the invite
 * page asks to join. The route must then lead that person to the trip, not tell
 * them their brand-new invite was already used.
 */
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { afterAll, beforeEach, describe, it } from "bun:test"
import { assertStatus, installNitroGlobals, makeEvent, type Handler } from "../route-test-harness"
import { parseParamsOrFail } from "../utils/friendly-error"

installNitroGlobals()
const { db } = await import("../db")

const TOKEN = "22222222-aaaa-4bbb-8ccc-222222222222"
const original = { findFirst: db.query.tripMembers.findFirst, update: db.update }

afterAll(() => {
  db.query.tripMembers.findFirst = original.findFirst
  db.update = original.update
})

const accept = (await import("../api/invites/[token].post")).default as unknown as Handler<{
  tripId: string
}>

let row: Record<string, unknown> | undefined
let saved: Record<string, unknown> | undefined

beforeEach(() => {
  installNitroGlobals()
  ;(globalThis as Record<string, unknown>).parseParamsOrFail = parseParamsOrFail
  row = undefined
  saved = undefined
  db.query.tripMembers.findFirst = (async () =>
    row) as unknown as typeof db.query.tripMembers.findFirst
  db.update = (() => ({
    set: (values: Record<string, unknown>) => {
      saved = values
      return { where: async () => undefined }
    },
  })) as unknown as typeof db.update
})

const open = (userId: string) => accept(makeEvent({ userId, params: { token: TOKEN } }))

describe("POST /api/invites/:token", () => {
  it("leads to the trip when signing in already accepted the invite", async () => {
    row = { id: "m1", tripId: "trip-1", status: "active", userId: "ana" }
    assert.equal((await open("ana")).tripId, "trip-1")
  })

  it("does not give the trip to someone else holding a used link", async () => {
    row = { id: "m1", tripId: "trip-1", status: "active", userId: "ana" }
    await assertStatus(open("ben"), 410, /already been used/)
  })

  it("keeps the link working for the person who joined with it", async () => {
    row = { id: "m1", tripId: "trip-1", status: "pending", invitedEmail: "ana@example.com" }
    assert.equal((await open("ana")).tripId, "trip-1")
    assert.deepEqual(saved, { userId: "ana", status: "active" })
  })

  it("says who to ask when the invite is spent or too old", async () => {
    await assertStatus(open("ana"), 410, /Ask .* for a new one/)
    row = { id: "m1", tripId: "trip-1", status: "pending", expiresAt: new Date(0) }
    await assertStatus(open("ana"), 410, /expired\. Ask .* for a new one/)
  })

  it("joins the same way when signing in accepts the invite", () => {
    const auth = readFileSync(new URL("./auth.ts", import.meta.url), "utf8")
    assert.match(auth, /\.set\(joinedMember\(session\.userId\)\)/)
    assert.doesNotMatch(auth, /inviteToken: null/)
  })
})
