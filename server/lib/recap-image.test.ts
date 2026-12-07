import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "bun:test"
import { countries } from "#shared/utils/countries"
import { recapHeadline, type YearRecap } from "#shared/utils/recap"
import { renderRecapImage, type RecapFonts } from "./recap-image"

const font = (weight: number) =>
  readFileSync(new URL(`../assets/fonts/dm-sans-${weight}.woff`, import.meta.url))
const fonts: RecapFonts = { regular: font(400), bold: font(700) }

const recap: YearRecap = {
  year: 2026,
  partial: true,
  trips: 6,
  countries: [
    { code: "JP", name: "Japan" },
    { code: "TH", name: "Thailand" },
    { code: "GB", name: "United Kingdom" },
  ],
  flights: 14,
  distanceKm: 52_340,
  earthLaps: 1.3,
  longestFlightKm: 10_880,
  daysAway: 41,
}

function pngSize(png: Buffer): { width: number; height: number } {
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "not a PNG")
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

describe("renderRecapImage", () => {
  it("renders the link preview at 1200×630", async () => {
    const png = await renderRecapImage(recap, { format: "og", displayName: "Jia", fonts })
    assert.deepEqual(pngSize(png), { width: 1200, height: 630 })
  })

  it("renders the story at 1080×1920", async () => {
    const png = await renderRecapImage(recap, { format: "story", displayName: null, fonts })
    assert.deepEqual(pngSize(png), { width: 1080, height: 1920 })
  })

  it("copes with sixty countries and a long name with emoji", async () => {
    const many = {
      ...recap,
      countries: countries.slice(0, 60).map((c) => ({ code: c.alpha2, name: c.name })),
    }
    const name = "🌏 ".repeat(5) + "A".repeat(80)
    for (const format of ["og", "story"] as const) {
      const png = await renderRecapImage(many, { format, displayName: name, fonts })
      assert.ok(pngSize(png).width > 0)
    }
  })
})

describe("recapHeadline", () => {
  it("uses the name when given, and says so far for a running year", () => {
    assert.equal(recapHeadline(recap, "Jia"), "Jia's 2026 in travel so far")
    assert.equal(recapHeadline({ ...recap, partial: false }, "  "), "My 2026 in travel")
  })

  it("caps the name at 40 characters", () => {
    assert.equal(recapHeadline(recap, "x".repeat(60)), `${"x".repeat(40)}'s 2026 in travel so far`)
  })
})
