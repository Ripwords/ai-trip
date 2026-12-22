import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { keyBytes, pushStanding, subscriptionOf } from "./push-support"

const phone = { ios: false, installed: false, supported: true, permission: "default" as const }

describe("pushStanding", () => {
  it("asks iPhone owners to add the app first, since Safari tabs can't receive any", () => {
    assert.equal(pushStanding({ ...phone, ios: true, supported: false }, false), "install-first")
    assert.equal(pushStanding({ ...phone, ios: true, installed: true }, false), "off")
  })

  it("does not promise anything on a browser that can't", () => {
    assert.equal(pushStanding({ ...phone, supported: false }, false), "unsupported")
    assert.equal(
      pushStanding({ ...phone, ios: true, installed: true, supported: false }, false),
      "unsupported",
    )
  })

  it("is on only with both the permission and a subscription", () => {
    assert.equal(pushStanding({ ...phone, permission: "granted" }, true), "on")
    assert.equal(pushStanding({ ...phone, permission: "granted" }, false), "off")
    assert.equal(pushStanding(phone, false), "off")
  })

  it("knows a refusal, which only the phone's settings can undo", () => {
    assert.equal(pushStanding({ ...phone, permission: "denied" }, true), "blocked")
  })
})

describe("keyBytes", () => {
  it("decodes the URL-safe key push servers hand out", () => {
    assert.deepEqual([...keyBytes("-_8")], [251, 255])
  })
})

describe("a browser that is already subscribed", () => {
  const subscribed = () => {
    const calls: string[] = []
    return {
      calls,
      endpoint: "https://push.example/a",
      unsubscribe: async () => !!calls.push("off"),
    }
  }

  it("counts when it is this person's", async () => {
    const subscription = subscribed()
    assert.equal(await subscriptionOf(subscription, async () => true), subscription)
    assert.deepEqual(subscription.calls, [])
  })

  it("stops when it belongs to whoever used this device before", async () => {
    const subscription = subscribed()
    assert.equal(await subscriptionOf(subscription, async () => false), null)
    assert.deepEqual(subscription.calls, ["off"])
  })

  it("is left alone when the server can't say", async () => {
    const subscription = subscribed()
    const unreachable = async () => Promise.reject(new Error("offline"))
    assert.equal(await subscriptionOf(subscription, unreachable), subscription)
    assert.deepEqual(subscription.calls, [])
  })
})
