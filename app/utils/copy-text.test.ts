import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { copyText } from "./copy-text"

const original = Object.getOwnPropertyDescriptor(globalThis, "navigator")
function stubClipboard(clipboard: unknown) {
  Object.defineProperty(globalThis, "navigator", { value: { clipboard }, configurable: true })
}

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "navigator", original)
})

describe("copyText", () => {
  it("copies and reports success", async () => {
    let copied = ""
    stubClipboard({ writeText: async (t: string) => void (copied = t) })
    assert.equal(await copyText("https://x.test/a"), true)
    assert.equal(copied, "https://x.test/a")
  })

  it("reports failure when the browser refuses", async () => {
    stubClipboard({ writeText: async () => Promise.reject(new Error("NotAllowedError")) })
    assert.equal(await copyText("x"), false)
  })

  it("reports failure when there is no clipboard at all", async () => {
    stubClipboard(undefined)
    assert.equal(await copyText("x"), false)
  })
})
