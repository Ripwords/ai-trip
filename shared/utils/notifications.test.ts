import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isPushServiceUrl } from "./notifications"

describe("isPushServiceUrl", () => {
  it("accepts the push services browsers use", () => {
    for (const url of [
      "https://jmt17.google.com/fcm/send/abc",
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-sg2p.notify.windows.com/w/?token=abc",
    ])
      assert.equal(isPushServiceUrl(url), true, url)
  })

  it("refuses anything the server has no reason to call", () => {
    for (const url of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://169.254.169.254/latest/meta-data",
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilpush.apple.com/x",
      "https://user@web.push.apple.com/x",
      "https://web.push.apple.com:8443/x",
      "not a url",
    ])
      assert.equal(isPushServiceUrl(url), false, url)
  })
})
