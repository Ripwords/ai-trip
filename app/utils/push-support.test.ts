import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { keyBytes, pushStanding } from "./push-support"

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
