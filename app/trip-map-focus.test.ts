import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const map = read("./components/TripMap.vue")
const page = read("./pages/trips/[id].vue")

describe("the map and the list lead to each other", () => {
  it("makes stop markers clickable, or gmp-click never fires", () => {
    const stopMarker = map.match(/const marker = new MClass\(\{[\s\S]*?\}\)/)?.[0] ?? ""
    expect(stopMarker).toContain("gmpClickable: true")
  })

  it("keeps a requested point until the revealed map has been drawn", () => {
    const centre = map.match(/function centerOnPoint[\s\S]*?\n\}/)?.[0] ?? ""
    expect(centre).toContain("if (!map || mapHidden)")
    expect(map).toMatch(/mapHidden = hidden\s+if \(revealed && map\) updateMarkers\(\)/)
  })

  it("opens the map on a phone when asked to show the stay", () => {
    const focus = page.match(/function handleAccommodationFocus[\s\S]*?\n\}/)?.[0] ?? ""
    expect(focus).toContain('dayView.value = "map"')
    expect(focus).toContain("centerOnPoint(point)")
  })
})
