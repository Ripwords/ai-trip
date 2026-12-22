import { describe, expect, it } from "bun:test"
import { isOutOfCredits, rateLimitWaitMs } from "./rate-limit"

const limited = (reset?: string) => ({
  statusCode: 429,
  response: { headers: new Headers(reset ? { "x-ratelimit-reset": reset } : {}) },
})

describe("telling the two 429s apart", () => {
  it("knows spent credits by the code the server sends", () => {
    expect(isOutOfCredits({ data: { data: { code: "out-of-credits" } } })).toBe(true)
    expect(isOutOfCredits(limited())).toBe(false)
    expect(isOutOfCredits(null)).toBe(false)
  })

  it("waits until the limit resets", () => {
    expect(rateLimitWaitMs(limited("30000"), 10_000)).toBe(20_000)
  })

  it("never waits forever or not at all, whatever the clocks say", () => {
    expect(rateLimitWaitMs(limited("9999999"), 0)).toBe(60_000)
    expect(rateLimitWaitMs(limited("5"), 10_000)).toBe(1_000)
    expect(rateLimitWaitMs(limited(), 0)).toBe(15_000)
    expect(rateLimitWaitMs(limited("soon"), 0)).toBe(15_000)
  })
})
