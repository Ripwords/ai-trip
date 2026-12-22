import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const page = source("./pages/trips/[id].vue")
const card = source("./components/ActivityCard.vue")
const panel = source("./components/ItineraryReviewPanel.vue")

describe("help on the stop", () => {
  it("offers a fix to editors only, and lets anyone hide the line", () => {
    const line = card.match(/<div[^>]*data-stop-finding[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? ""
    expect(line).toContain("Suggest a fix")
    expect(line).toContain("Hide")
    expect(line).toMatch(/v-if="canSuggestFix"/)
    expect(line).not.toContain("text-xs")
    expect(page).toContain(':can-suggest-fix="!isViewer"')
  })
})

describe("hiding a line", () => {
  it("leaves the keyboard on the stop it was hidden from", () => {
    const hide = page.match(/async function handleHideFinding[\s\S]*?\n}/)?.[0] ?? ""
    expect(hide).toContain("focusStopMenu(stopId)")
  })
})

describe("the Review tab", () => {
  it("has no tiles, scope switch or machine words", () => {
    for (const gone of ["summary.", "scope", "Deep review", "Recommendation:", "text-xs"]) {
      expect(panel.includes(gone)).toBe(false)
    }
  })

  it("puts the paid look, with its cost, after the free results", () => {
    const template = panel.slice(panel.indexOf("<template>"))
    expect(template.indexOf("Ask AI to look deeper")).toBeGreaterThan(
      template.indexOf("in grouped.days"),
    )
    expect(template).toContain("1 AI credit")
  })
})

describe("the sparkle", () => {
  it("marks AI actions, not headings or links", () => {
    expect(source("./components/VisaChecker.vue").includes("lucide:sparkles")).toBe(false)
    expect(source("./components/CountryDetailPanel.vue").includes("lucide:sparkles")).toBe(false)
  })
})
