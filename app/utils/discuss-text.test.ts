import { describe, expect, it } from "bun:test"
import { discussErrorText, replyAnnouncement } from "./discuss-text"

describe("discussErrorText", () => {
  const headers = (reset?: number) =>
    new Headers(reset === undefined ? {} : { "x-ratelimit-reset": String(reset) })

  it("says how long to wait when messages came too fast", () => {
    expect(discussErrorText(429, headers(31_000), { message: "Too Many Requests" }, 1_000)).toBe(
      "You're sending messages quickly. Try again in 30 seconds.",
    )
  })

  it("keeps the server's own sentence when AI credits ran out", () => {
    const body = { message: "You've used all your AI credits.", data: { code: "out-of-credits" } }
    expect(discussErrorText(429, headers(31_000), body, 1_000)).toBe(
      "You've used all your AI credits.",
    )
  })

  it("never shows a status line or raw JSON", () => {
    const fallback = "The planner isn't available right now. Please try again."
    expect(discussErrorText(500, headers(), { message: "Server Error" })).toBe(fallback)
    expect(discussErrorText(400, headers(), { message: '[{"code":"x"}]' })).toBe(fallback)
    expect(discussErrorText(502, headers(), null)).toBe(fallback)
    expect(discussErrorText(500, headers(), { message: "connect ECONNREFUSED db" })).toBe(fallback)
  })
})

describe("replyAnnouncement", () => {
  it("reads the reply as plain words", () => {
    expect(
      replyAnnouncement({
        content: "## Day 2\n\n**Senso-ji** is [closed](https://x.y).\n- Swap it",
      }),
    ).toBe("Day 2 Senso-ji is closed. Swap it")
  })

  it("says how many suggestions came with it", () => {
    expect(replyAnnouncement({ content: "Here you go.", proposals: [1] })).toBe(
      "Here you go. 1 suggestion to review.",
    )
    expect(replyAnnouncement({ content: "", proposals: [1, 2] })).toBe("2 suggestions to review.")
  })
})
