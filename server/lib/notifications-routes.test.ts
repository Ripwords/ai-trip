process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { afterAll, beforeEach, describe, it } from "bun:test"
import type { NotificationSettings } from "../../shared/utils/notifications"
import {
  assertStatus,
  installNitroGlobals,
  makeEvent,
  resetHarness,
  type Handler,
} from "../route-test-harness"

installNitroGlobals()

const { db } = await import("../db")
const settings = (await import("../api/user/notifications/index.get"))
  .default as unknown as Handler<NotificationSettings>
const save = (await import("../api/user/notifications/index.put")).default as unknown as Handler<{
  muted: string[]
}>
const addDevice = (await import("../api/user/notifications/devices.post"))
  .default as unknown as Handler<unknown>
const removeDevice = (await import("../api/user/notifications/devices.delete"))
  .default as unknown as Handler<unknown>

const isMine = (await import("../api/user/notifications/devices/mine.post"))
  .default as unknown as Handler<{ mine: boolean }>

const ME = "user-me"
const original = {
  insert: db.insert,
  findFirst: db.query.notificationPreferences.findFirst,
  publicKey: process.env.VAPID_PUBLIC_KEY,
  privateKey: process.env.VAPID_PRIVATE_KEY,
}
let written: unknown[] = []

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

afterAll(() => {
  db.insert = original.insert
  db.query.notificationPreferences.findFirst = original.findFirst
  restoreEnv("VAPID_PUBLIC_KEY", original.publicKey)
  restoreEnv("VAPID_PRIVATE_KEY", original.privateKey)
})

beforeEach(() => {
  installNitroGlobals()
  resetHarness()
  written = []
  process.env.VAPID_PUBLIC_KEY = "the-public-key"
  process.env.VAPID_PRIVATE_KEY = "the-private-key"
  db.insert = (() => ({
    values: (row: unknown) => ({
      onConflictDoUpdate: async () => {
        written.push(row)
      },
    }),
  })) as unknown as typeof db.insert
  db.query.notificationPreferences.findFirst = (async () => ({
    userId: ME,
    muted: ["flights"],
  })) as unknown as typeof original.findFirst
})

const device = (endpoint: string) => ({ endpoint, keys: { p256dh: "BPub_key-1", auth: "aa-_1" } })

describe("notification settings", () => {
  it("gives the browser the public key only", async () => {
    const result = await settings(makeEvent({ userId: ME }))
    assert.deepEqual(result, {
      available: true,
      publicKey: "the-public-key",
      muted: ["flights"],
    })
  })

  it("says so when the server has no keys", async () => {
    delete process.env.VAPID_PRIVATE_KEY
    assert.deepEqual(await settings(makeEvent({ userId: ME })), { available: false })
  })

  it("saves known kinds once each", async () => {
    await save(makeEvent({ userId: ME, body: { muted: ["trips", "trips"] } }))
    assert.deepEqual(written, [{ userId: ME, muted: ["trips"] }])
    await assertStatus(save(makeEvent({ userId: ME, body: { muted: ["ads"] } })), 400)
  })
})

describe("devices", () => {
  it("adds this browser for the person signed in", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc"
    await addDevice(makeEvent({ userId: ME, body: device(endpoint) }))
    assert.deepEqual(written, [{ endpoint, userId: ME, p256dh: "BPub_key-1", auth: "aa-_1" }])
  })

  it("never lets a caller choose where the server posts", async () => {
    for (const endpoint of ["https://evil.example/x", "http://169.254.169.254/latest"])
      await assertStatus(addDevice(makeEvent({ userId: ME, body: device(endpoint) })), 400)
    assert.equal(written.length, 0)
  })

  it("needs a signed-in person", async () => {
    const body = device("https://web.push.apple.com/a")
    for (const route of [settings, save, addDevice, removeDevice, isMine])
      await assertStatus(route(makeEvent({ userId: null, body })), 401)
  })
})
