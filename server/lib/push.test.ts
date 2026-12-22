process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { NotificationKind } from "../../shared/utils/notifications"
import type { Device, PushDeps } from "./push"

const { notify, remind } = await import("./push")

const PAYLOAD = { title: "Lisbon tomorrow", body: "Pack.", url: "/trips/1", tag: "trip:1" }

function setup(devices: Device[], send: PushDeps["send"] = async () => {}) {
  const calls = {
    asked: [] as { userIds: string[]; kind: NotificationKind }[],
    sent: [] as { id: string; payload: unknown }[],
    removed: [] as string[],
    claimed: new Set<string>(),
  }
  const deps: PushDeps = {
    async devices(userIds, kind) {
      calls.asked.push({ userIds, kind })
      return devices.filter((d) => userIds.includes(d.userId))
    },
    async remove(ids) {
      calls.removed.push(...ids)
    },
    async claim(userId, key) {
      const id = `${userId} ${key}`
      if (calls.claimed.has(id)) return false
      calls.claimed.add(id)
      return true
    },
    async send(device, payload) {
      calls.sent.push({ id: device.id, payload })
      await send(device, payload)
    },
  }
  return { calls, deps }
}

const device = (id: string, userId = "ana"): Device => ({
  id,
  userId,
  endpoint: `https://web.push.apple.com/${id}`,
  p256dh: "p",
  auth: "a",
})
const refuse = (statusCode: number) => async () => {
  throw Object.assign(new Error("refused"), { statusCode })
}

describe("notify", () => {
  it("sends to every device of every person and says how many arrived", async () => {
    const { calls, deps } = setup([device("phone"), device("laptop"), device("tablet", "ben")])
    assert.equal(await notify(["ana", "ben"], "trips", PAYLOAD, deps), 3)
    assert.deepEqual(
      calls.sent.map((s) => s.id),
      ["phone", "laptop", "tablet"],
    )
    assert.deepEqual(calls.sent[0]!.payload, PAYLOAD)
    assert.deepEqual(calls.asked, [{ userIds: ["ana", "ben"], kind: "trips" }])
  })

  it("forgets a device the push service says is gone", async () => {
    for (const status of [404, 410]) {
      const { calls, deps } = setup([device("old")], refuse(status))
      assert.equal(await notify(["ana"], "trips", PAYLOAD, deps), 0)
      assert.deepEqual(calls.removed, ["old"])
    }
  })

  it("keeps a device through a passing failure", async () => {
    const { calls, deps } = setup([device("phone")], refuse(503))
    assert.equal(await notify(["ana"], "trips", PAYLOAD, deps), 0)
    assert.deepEqual(calls.removed, [])
  })

  it("never fails the request it is part of", async () => {
    const { deps } = setup([])
    deps.devices = async () => {
      throw new Error("database is away")
    }
    assert.equal(await notify(["ana"], "trips", PAYLOAD, deps), 0)
  })

  it("asks nothing when there is nobody to tell", async () => {
    const { calls, deps } = setup([])
    assert.equal(await notify([], "trips", PAYLOAD, deps), 0)
    assert.equal(calls.asked.length, 0)
  })
})

describe("remind", () => {
  it("sends a reminder once, however often the job runs", async () => {
    const { calls, deps } = setup([device("phone")])
    assert.equal(await remind("ana", "trip:1:week", "trips", PAYLOAD, deps), true)
    assert.equal(await remind("ana", "trip:1:week", "trips", PAYLOAD, deps), false)
    assert.equal(calls.sent.length, 1)
  })

  it("leaves a reminder unclaimed while the person has no device", async () => {
    const { calls, deps } = setup([])
    assert.equal(await remind("ana", "trip:1:week", "trips", PAYLOAD, deps), false)
    assert.equal(calls.claimed.size, 0)
  })
})
