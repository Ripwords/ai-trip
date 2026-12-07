import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { countries } from "#shared/utils/countries"
import {
  DEFAULT_DESIGN,
  NO_PASSPORT,
  hasCuratedCover,
  passportCoverDesign,
} from "./passport-covers"

/** Which channel dominates a #rrggbb colour, enough to tell red from blue from green. */
function hue(hex: string): "red" | "green" | "blue" {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  if (r >= g && r >= b) return "red"
  return g >= b ? "green" : "blue"
}

describe("passport cover designs", () => {
  it("applies the EU burgundy standard to member states", () => {
    const codes = ["FR", "DE", "IT", "ES", "IE"]
    const covers = new Set(codes.map((code) => passportCoverDesign(code).cover))

    assert.equal(covers.size, 1)
  })

  it("keeps Croatia distinct, the documented exception to that standard", () => {
    assert.notEqual(passportCoverDesign("HR").cover, passportCoverDesign("FR").cover)
  })

  it("shares one colour across Andean Community members", () => {
    const covers = new Set(["BO", "CO", "EC", "PE"].map((c) => passportCoverDesign(c).cover))

    assert.equal(covers.size, 1)
  })

  it("uses silver lettering where the cover calls for it", () => {
    assert.equal(passportCoverDesign("NZ").foil, "silver")
    assert.equal(passportCoverDesign("CH").foil, "silver")
    assert.equal(passportCoverDesign("FR").foil, "gold")
  })

  it("falls back to navy for uncurated countries", () => {
    assert.deepEqual(passportCoverDesign("ZZ"), DEFAULT_DESIGN)
    assert.equal(hasCuratedCover("ZZ"), false)
  })

  it("is case insensitive", () => {
    assert.deepEqual(passportCoverDesign("jp"), passportCoverDesign("JP"))
    assert.equal(hasCuratedCover("jp"), true)
  })

  it("draws Malaysia's passport red, not navy", () => {
    assert.equal(hue(passportCoverDesign("MY").cover), "red")
  })

  it("follows the researched colour families where the old table was wrong", () => {
    assert.equal(hue(passportCoverDesign("VN").cover), "blue") // navy since 2022
    assert.equal(hue(passportCoverDesign("EG").cover), "green")
    assert.equal(hue(passportCoverDesign("TW").cover), "green")
    assert.equal(hue(passportCoverDesign("NG").cover), "green")
    assert.equal(hue(passportCoverDesign("NO").cover), "red")
  })

  it("has a researched cover for every passport-issuing country in the country list", () => {
    const missing = countries
      .map((c) => c.alpha2)
      .filter((code) => !NO_PASSPORT.has(code) && !hasCuratedCover(code))
    assert.deepEqual(missing, [])
  })

  it("draws territories with the passport they actually carry", () => {
    assert.deepEqual(passportCoverDesign("PR"), passportCoverDesign("US"))
    assert.deepEqual(passportCoverDesign("CK"), passportCoverDesign("NZ"))
  })

  it("always returns a usable colour and foil", () => {
    for (const code of ["FR", "JP", "NZ", "ZA", "ZZ", "US"]) {
      const design = passportCoverDesign(code)
      assert.match(design.cover, /^#[0-9a-f]{6}$/i)
      assert.ok(["gold", "silver"].includes(design.foil))
    }
  })
})
