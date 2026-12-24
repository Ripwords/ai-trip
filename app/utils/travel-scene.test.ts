import { describe, expect, it } from "bun:test"
import { countryByAlpha2 } from "#shared/utils/countries"
import { COUNTRY_SCENES, createScene, SCENE_KINDS, sceneForCountry, type Pen } from "./travel-scene"

function record() {
  const colours = new Set<string>()
  const rects: number[][] = []
  const pen: Pen = {
    fillStyle: "",
    fillRect(...rect) {
      colours.add(String(this.fillStyle))
      rects.push(rect)
    },
  }
  return { pen, colours, rects }
}

const SIZES = [
  [160, 56],
  [230, 120],
  [600, 48],
] as const

describe("sceneForCountry", () => {
  it("matches the landscape people go there for", () => {
    expect(sceneForCountry("MV")).toBe("coast")
    expect(sceneForCountry("CH")).toBe("peaks")
    expect(sceneForCountry("AE")).toBe("desert")
    expect(sceneForCountry("JP")).toBe("rail")
  })

  it("falls back to the coast in Oceania, a skyline elsewhere, and a train with no country", () => {
    expect(sceneForCountry("TV")).toBe("coast")
    expect(sceneForCountry("DE")).toBe("city")
    expect(sceneForCountry(null)).toBe("rail")
    expect(sceneForCountry(undefined)).toBe("rail")
  })

  it("lists only real countries, each once", () => {
    const codes = Object.values(COUNTRY_SCENES).flat()
    expect(codes.filter((code) => !countryByAlpha2.has(code))).toEqual([])
    expect(new Set(codes).size).toBe(codes.length)
  })
})

describe("createScene", () => {
  for (const kind of SCENE_KINDS) {
    it(`draws ${kind} at every card size on whole pixels`, () => {
      for (const [width, height] of SIZES) {
        for (const dark of [false, true]) {
          const { pen, rects } = record()
          const scene = createScene(kind, { width, height, dark })
          scene.paintBackdrop(pen)
          scene.paintFrame(pen, 3.7)
          expect(rects.length).toBeGreaterThan(height)
          expect(rects.flat().every(Number.isInteger)).toBe(true)
        }
      }
    })

    it(`moves ${kind} over time, and draws the same moment the same way`, () => {
      const at = (t: number) => {
        const { pen, rects } = record()
        createScene(kind, { width: 230, height: 120, dark: false }).paintFrame(pen, t)
        return JSON.stringify(rects)
      }
      expect(at(1)).toBe(at(1))
      expect(at(1)).not.toBe(at(6))
    })

    it(`keeps ${kind} warm at night, never navy`, () => {
      const { pen, colours } = record()
      const scene = createScene(kind, { width: 230, height: 120, dark: true })
      scene.paintBackdrop(pen)
      scene.paintFrame(pen, 2)
      const blue = [...colours].filter(
        (c) => parseInt(c.slice(5, 7), 16) > parseInt(c.slice(1, 3), 16),
      )
      expect(blue).toEqual([])
    })
  }
})
