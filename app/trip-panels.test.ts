import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { ref } from "vue"
import { whenSet } from "./utils/when-set"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const page = read("./pages/trips/[id].vue")
const panels = read("./utils/trip-panels.ts")
const lazy = [...new Set([...page.matchAll(/<Lazy(\w+)/g)].map((match) => match[1]))]

describe("the parts of a trip page that are not on screen first", () => {
  it("load after the page, not with it", () => {
    for (const name of [
      "TripOverview",
      "ItineraryReviewPanel",
      "TripNotesPanel",
      "ChecklistPanel",
      "ExpenseTracker",
      "ReservationTracker",
      "TripMembers",
      "TripActivityLog",
      "AddFlightForm",
      "FlightCard",
      "LayoverCard",
      "TripMap",
      "AiDock",
      "TripSettingsSheet",
      "GenerateSheet",
      "EditActivityModal",
      "AddActivityModal",
    ]) {
      expect(lazy).toContain(name)
      expect(page).not.toMatch(new RegExp(`<${name}\\b`))
    }
  })

  it("are all fetched once the page is idle, so every tab still opens offline", () => {
    // The globe is 450 KB of 3D code, and was never kept offline.
    for (const name of lazy.filter((name) => name !== "FlightGlobe"))
      expect(panels).toContain(`import("../components/${name}.vue")`)
    expect(page).toMatch(
      /onNuxtReady\(async \(\) => \{\s+await loadPanels\(\)\s+await loadTripTabs\(\)/,
    )
  })

  it("load at once when someone opens a sheet before the page is idle", () => {
    expect(page).toMatch(/watch\(\s*sheetWanted,[\s\S]*?loadPanels\(\)/)
  })

  it("scrolls to the country field even when the settings arrive already open", () => {
    const sheet = read("./components/TripSettingsSheet.vue")
    expect(sheet).toMatch(/props\.focusField\],[\s\S]*?\{ deep: true, immediate: true \}/)
  })
})

describe("whenSet", () => {
  it("answers at once when the ref already has a value", async () => {
    expect(await whenSet(ref("map"))).toBe("map")
  })

  it("waits for a component that is still loading", async () => {
    const target = ref<string | null>(null)
    const waiting = whenSet(target)
    target.value = "map"
    expect(await waiting).toBe("map")
  })
})
