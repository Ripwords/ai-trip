import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { globePalette, MAP_PALETTE, mapPalette } from "./map-palette"

describe("map palette", () => {
  it("uses pale blue water and paper land in light mode", () => {
    assert.equal(MAP_PALETTE.light.water, "#c7dfed")
    assert.equal(MAP_PALETTE.light.land, "#f9f6f2")
  })

  it("keeps the dark sea warm and neutral instead of navy", () => {
    const [r, , b] = [1, 3, 5].map((i) => parseInt(MAP_PALETTE.dark.water.slice(i, i + 2), 16))
    assert.ok(b! <= r!, `dark water ${MAP_PALETTE.dark.water} leans blue`)
  })

  it("keeps land distinct from water in dark mode, so continents stay readable", () => {
    assert.notEqual(MAP_PALETTE.dark.land, MAP_PALETTE.dark.water)
    assert.notEqual(MAP_PALETTE.dark.land, "#212b2e")
  })

  it("defines the same colours for both themes", () => {
    assert.deepEqual(Object.keys(MAP_PALETTE.dark).sort(), Object.keys(MAP_PALETTE.light).sort())
  })

  it("picks the palette for the current theme", () => {
    assert.equal(mapPalette(true), MAP_PALETTE.dark)
    assert.equal(mapPalette(false), MAP_PALETTE.light)
  })
})

function luminance(hex: string) {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function contrast(a: string, b: string) {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe("globe palette", () => {
  it("separates the warm dark ocean, land and borders from their surroundings", () => {
    const { water, background, land, border } = globePalette(true)
    assert.ok(
      parseInt(water.slice(1, 3), 16) > parseInt(water.slice(5, 7), 16),
      "water should lean warm",
    )
    assert.ok(contrast(water, background) >= 1.5)
    assert.ok(contrast(land, water) >= 1.6)
    assert.ok(contrast(border, land) >= 2)
  })

  it("keeps every dark travel fill and flight path visible over land and sea", () => {
    const p = globePalette(true)
    for (const key of ["visited", "layover", "want", "route"] as const) {
      assert.ok(contrast(p[key], p.land) >= 3, key)
      assert.ok(contrast(p[key], p.water) >= 3, key)
    }
  })

  it("outlines the sphere against both backgrounds, including where pale land reaches the edge", () => {
    for (const dark of [false, true]) {
      const { rim, background } = globePalette(dark)
      assert.ok(contrast(rim, background) >= 3)
    }
  })
})

describe("maps drawn in CSS follow the shared palette", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
  const varIn = (block: string, name: string) =>
    block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))?.[1]
  const blockAfter = (source: string, selector: string) =>
    source.slice(source.indexOf(`${selector} {`)).split("}")[0]!

  it("2D scratch map", () => {
    const source = read("../components/ScratchMap.vue")
    for (const [selector, p] of [
      [".scratch-map", MAP_PALETTE.light],
      [".dark .scratch-map", MAP_PALETTE.dark],
    ] as const) {
      const block = blockAfter(source, selector)
      assert.equal(varIn(block, "map-ocean"), p.water, selector)
      assert.equal(varIn(block, "map-country"), p.land, selector)
      assert.equal(varIn(block, "map-country-hover"), p.landHover, selector)
      assert.equal(varIn(block, "map-border"), p.border, selector)
      assert.equal(varIn(block, "map-visited"), p.visited, selector)
      assert.equal(varIn(block, "map-layover"), p.layover, selector)
      assert.equal(varIn(block, "map-want"), p.want, selector)
    }
  })

  it("travel-history route map", () => {
    const source = read("../components/PassportHero.vue")
    for (const [selector, p] of [
      [".passport-shell", MAP_PALETTE.light],
      [".dark .passport-shell", MAP_PALETTE.dark],
    ] as const) {
      const block = blockAfter(source, selector)
      assert.equal(varIn(block, "passport-water"), p.water, selector)
      assert.equal(varIn(block, "passport-land"), p.land, selector)
      assert.equal(varIn(block, "passport-border"), p.border, selector)
      assert.equal(varIn(block, "passport-route"), p.route, selector)
    }
  })
})
