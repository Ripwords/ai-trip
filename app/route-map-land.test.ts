import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { routeMapLand } from "../scripts/route-map-land"
import land from "./data/route-map-land.json"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const hero = read("./components/PassportHero.vue")

describe("the route map's land", () => {
  it("matches what `bun run map:land` writes", () => {
    expect(land).toEqual(routeMapLand())
  })

  it("draws every country", () => {
    expect(land.countries.length).toBe(241)
    for (const path of land.countries) expect(path).toMatch(/^M-?\d/)
  })

  it("stays out of the page's own script and HTML", () => {
    expect(hero).not.toContain("countries-50m")
    expect(hero).not.toMatch(/^import .*route-map-land/m)
    expect(hero).toContain('import("../data/route-map-land.json")')
    expect(hero).toMatch(/onMounted\([\s\S]*?loadLand/)
  })

  it("is fetched only where the map is shown", () => {
    expect(hero).toMatch(/variant !== "full"/)
  })
})

describe("the countries map", () => {
  it("is as tall on a phone as the placeholder it replaces", () => {
    const min = read("./components/ScratchMap.vue").match(
      /\.scratch-map svg \{\s+min-height: (\w+);/,
    )?.[1]
    expect(min).toBeDefined()
    expect(read("./components/SkeletonMap.vue")).toContain(`max-sm:min-h-[${min}]`)
  })

  it("is drawn in the browser, so its outlines are not sent twice", () => {
    expect(read("./pages/travels.vue")).toMatch(
      /<ClientOnly v-if="mapMode === '2d'">[\s\S]*?<LazyScratchMap[\s\S]*?<SkeletonMap mode="2d" \/>[\s\S]*?<\/ClientOnly>/,
    )
  })
})
