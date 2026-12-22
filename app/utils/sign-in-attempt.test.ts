import { describe, expect, it } from "bun:test"
import { signInAttempt } from "./sign-in-attempt"

describe("signInAttempt", () => {
  it("stays busy while the browser leaves for Google", async () => {
    const attempt = signInAttempt(async () => ({ error: null }))
    const running = attempt.start()
    expect(attempt.pending.value).toBe(true)
    await running
    expect(attempt.pending.value).toBe(true)
    expect(attempt.failed.value).toBe(false)
  })

  it("lets go of the button and says so when Google is refused", async () => {
    const attempt = signInAttempt(async () => ({ error: { message: "no" } }))
    await attempt.start()
    expect(attempt.pending.value).toBe(false)
    expect(attempt.failed.value).toBe(true)
  })

  it("does the same when the network drops", async () => {
    const attempt = signInAttempt(async () => {
      throw new Error("offline")
    })
    await attempt.start()
    expect(attempt.pending.value).toBe(false)
    expect(attempt.failed.value).toBe(true)
  })

  it("clears the old failure on the next try", async () => {
    let error: unknown = "no"
    const attempt = signInAttempt(async () => ({ error }))
    await attempt.start()
    error = null
    await attempt.start()
    expect(attempt.failed.value).toBe(false)
  })

  it("is ready again when someone comes back from Google", async () => {
    const attempt = signInAttempt(async () => ({ error: null }))
    await attempt.start()
    attempt.reset()
    expect(attempt.pending.value).toBe(false)
  })
})
