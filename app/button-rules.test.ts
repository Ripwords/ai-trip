import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"

const root = new URL("./", import.meta.url)
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((name) => name.endsWith(".vue"))
  .sort()

const read = (name: string) => readFileSync(new URL(name, root), "utf8")

/**
 * Files that keep hand-made buttons, how many, and why. Everything else uses AppButton.
 */
const RAW_ALLOWED: Record<string, { count: number; why: string }> = {
  "components/TripOverview.vue": {
    count: 5,
    why: "the panel toggle on the map, days, places and next stops to pick from",
  },
  "components/TripOverviewMap.vue": { count: 3, why: "map style, filter and category controls" },
  "components/ExpenseTracker.vue": { count: 1, why: "a receipt thumbnail is the picture itself" },
  "components/TripDetailTabs.vue": { count: 3, why: "the tabs and their overflow menu" },
  "components/TripMap.vue": { count: 3, why: "map style, filter and category controls" },
  "pages/trips/new.vue": { count: 2, why: "opens the preferences, and the travel style chips" },
  "pages/trips/[id].vue": { count: 6, why: "rows in the share and more menus" },
  "components/AiDock.vue": { count: 3, why: "starter, think harder and quick action chips" },
  "components/AccommodationSection.vue": { count: 1, why: "a stay that shows itself on the map" },
  "components/EditActivityModal.vue": { count: 1, why: "opens and closes the details" },
  "components/ActivityCard.vue": {
    count: 16,
    why: "the card, its grip, menu rows, time chip, votes and comments toggle",
  },
  "components/CountryCombobox.vue": { count: 1, why: "a form field that opens a list" },
  "components/PlaceSearchInput.vue": { count: 1, why: "places to pick from" },
  "components/IdeasBucket.vue": { count: 1, why: "opens and closes the list" },
  "components/DayStrip.vue": { count: 1, why: "a tab for each day" },
  "components/DayHeading.vue": { count: 2, why: "the list or map switch, and the travel modes" },
  "components/AppButton.vue": { count: 1, why: "is the button" },
  "components/CountryDetailPanel.vue": { count: 1, why: "the three marks, one of them on" },
  "components/CountryList.vue": { count: 1, why: "a row in the list" },
  "components/GlobeScratchMap.vue": { count: 1, why: "a map control" },
  "components/ScratchMap.vue": { count: 4, why: "map controls" },
  "components/TravelHistory.vue": { count: 2, why: "year chips" },
  "components/TripPickerModal.vue": { count: 1, why: "trips to pick from" },
  "layouts/app.vue": { count: 2, why: "the account pill and a row in its menu" },
  "pages/shared/[token].vue": {
    count: 2,
    why: "day tabs, and a stop that shows itself on the map",
  },
  "pages/settings.vue": { count: 1, why: "the three themes, one of them on" },
  "components/ChecklistPanel.vue": {
    count: 6,
    why: "opening a list, the four rows of its menu, and a template to pick",
  },
}

/** Files that have not moved to AppButton yet. */
const NOT_YET = new Set<string>([
  "components/FlightGlobe.vue",
  "pages/index.vue",
  "pages/recap/[year].vue",
])

/** Opening tags, read past any ">" inside a quoted attribute. */
function openingTags(source: string, tag: string): string[] {
  const template = source.slice(source.indexOf("<template"))
  return template.match(new RegExp(`<${tag}(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^"'>])*>`, "g")) ?? []
}

function problems(name: string): string[] {
  const source = read(name)
  const found: string[] = []
  const raw = openingTags(source, "button")
  const allowed = RAW_ALLOWED[name]?.count ?? 0
  if (raw.length !== allowed) found.push(`${raw.length} raw buttons, ${allowed} allowed`)
  for (const tag of raw) {
    if (!/\s:?type=/.test(tag)) found.push("a raw button has no type")
    if (name !== "components/AppButton.vue" && !tag.includes("focus-ring")) {
      found.push("a raw button shows no focus")
    }
  }
  for (const tag of openingTags(source, "AppButton")) {
    if (tag.endsWith("/>") && !/\s:?label=/.test(tag)) found.push("an icon button has no label")
  }
  if (/\btext-xs\b|\btext-\[(?:[0-9]|1[0-3])(?:\.\d+)?px\]/.test(source)) {
    found.push("text under 14 px")
  }
  return found
}

describe("buttons and text", () => {
  test("every moved file follows the rules", () => {
    const broken = files
      .filter((name) => !NOT_YET.has(name))
      .flatMap((name) => problems(name).map((problem) => `${name}: ${problem}`))
    expect([...new Set(broken)]).toEqual([])
  })

  test("a file leaves the waiting list as soon as it follows the rules", () => {
    const stale = [...NOT_YET].filter((name) => !files.includes(name) || !problems(name).length)
    expect(stale).toEqual([])
  })
})
