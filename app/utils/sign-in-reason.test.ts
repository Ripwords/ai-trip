import { describe, expect, it } from "bun:test"
import { authErrorPath, signInReason } from "./sign-in-reason"

describe("signInReason", () => {
  it("says a shared trip is being copied", () => {
    expect(signInReason("/shared/22222222-aaaa-4bbb-8ccc-222222222222?copy=1")).toBe(
      "Sign in to copy this trip",
    )
  })
  it("says an invite is being accepted, without naming the trip", () => {
    expect(signInReason("/invite/22222222-aaaa-4bbb-8ccc-222222222222")).toBe(
      "Sign in to join this trip",
    )
  })
  it("has no reason for a plain visit or another page", () => {
    expect(signInReason(null)).toBeNull()
    expect(signInReason("/dashboard")).toBeNull()
    expect(signInReason("/shared/abc")).toBeNull()
    expect(signInReason("/invite/")).toBeNull()
  })
  it("ignores an address outside the app", () => {
    expect(signInReason("https://evil.example/invite/abc")).toBeNull()
    expect(signInReason("//evil.example/invite/abc")).toBeNull()
  })
})

describe("authErrorPath", () => {
  it("remembers where the visitor was going, so trying again keeps it", () => {
    const path = authErrorPath("/invite/abc")
    expect(path).toBe("/auth/error?redirect=%2Finvite%2Fabc")
  })
  it("carries nothing for a plain sign-in", () => {
    expect(authErrorPath("/dashboard")).toBe("/auth/error")
  })
})
