process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db"
import assert from "node:assert/strict"
import { describe, it } from "bun:test"
import {
  allowsLevel,
  GUEST_CODE_ALPHABET,
  normalizeGuestCode,
  readGuestTrips,
} from "../../shared/utils/guest-access"

const { addressBucket, newGuestCode, sameCode, shareIsLive } = await import("./guest-access")

describe("guest codes", () => {
  it("are 8 characters nobody mixes up", () => {
    for (let i = 0; i < 200; i++) assert.match(newGuestCode(), /^[2-9A-HJKMNP-Z]{8}$/)
    assert.equal(new Set(GUEST_CODE_ALPHABET).size, 31)
  })
  it("match however they were typed", () => {
    assert.equal(sameCode(" abcd-2345 ", "ABCD2345"), true)
    assert.equal(sameCode("ABCD2346", "ABCD2345"), false)
    assert.equal(sameCode("", "ABCD2345"), false)
    assert.equal(normalizeGuestCode("ab cd-23 45"), "ABCD2345")
  })
})

describe("counting tries per address", () => {
  it("treats one IPv6 network as one address", () => {
    const first = addressBucket("2001:db8:1:2::1")
    assert.equal(addressBucket("2001:0db8:0001:0002:ffff:1:2:3"), first)
    assert.notEqual(addressBucket("2001:db8:1:3::1"), first)
  })
  it("reads an IPv4 address the same in either form, and never stores it", () => {
    assert.equal(addressBucket("::ffff:203.0.113.9"), addressBucket("203.0.113.9"))
    assert.notEqual(addressBucket("203.0.113.8"), addressBucket("203.0.113.9"))
    assert.equal(addressBucket("203.0.113.9").includes("203"), false)
  })
})

describe("access", () => {
  it("includes everything below it", () => {
    assert.equal(allowsLevel("edit", "view"), true)
    assert.equal(allowsLevel("view", "edit"), false)
    assert.equal(allowsLevel("plan", "view"), false)
  })
  it("ends with the link", () => {
    assert.equal(shareIsLive({ shareToken: null, shareExpiresAt: null }), false)
    assert.equal(shareIsLive({ shareToken: "x", shareExpiresAt: new Date(0) }), false)
    assert.equal(shareIsLive({ shareToken: "x", shareExpiresAt: null }), true)
  })
  it("survives a cookie someone has edited", () => {
    for (const bad of ["{", "null", "[1]", '{"a":1}', undefined])
      assert.deepEqual(readGuestTrips(bad), {})
  })
})
