import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sendLink } from "./send-link"

const link = { title: "Kyoto", url: "https://trip.example/s/1" }
const named = (name: string) => Object.assign(new Error(name), { name })

describe("sendLink", () => {
  it("opens the phone's share sheet when there is one", async () => {
    const copied: string[] = []
    const copy = async (url: string) => copied.push(url) > 0
    assert.equal(await sendLink(link, { share: async () => {}, copy }), "shared")
    assert.deepEqual(copied, [])
  })

  it("does nothing more when the sheet is closed without choosing", async () => {
    const share = async () => Promise.reject(named("AbortError"))
    assert.equal(await sendLink(link, { share, copy: async () => true }), "cancelled")
  })

  it("copies when there is no sheet, or it refuses to open", async () => {
    assert.equal(await sendLink(link, { copy: async () => true }), "copied")
    const share = async () => Promise.reject(named("NotAllowedError"))
    assert.equal(await sendLink(link, { share, copy: async () => true }), "copied")
    assert.equal(await sendLink(link, { copy: async () => false }), "blocked")
  })
})
