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
  "components/AppButton.vue": { count: 1, why: "is the button" },
}

/** Files that have not moved to AppButton yet. */
const NOT_YET = new Set<string>([
  "components/AccommodationSection.vue",
  "components/ActivityCard.vue",
  "components/ActivityComments.vue",
  "components/AddActivityModal.vue",
  "components/AddFlightForm.vue",
  "components/AiDock.vue",
  "components/CalendarFeedSettings.vue",
  "components/ChecklistPanel.vue",
  "components/CountryCombobox.vue",
  "components/CountryDetailPanel.vue",
  "components/DayDraft.vue",
  "components/DayHeading.vue",
  "components/DayNotes.vue",
  "components/DaySection.vue",
  "components/DayStrip.vue",
  "components/EditActivityModal.vue",
  "components/ExpenseTracker.vue",
  "components/FlightCard.vue",
  "components/FlightGlobe.vue",
  "components/GenerateBar.vue",
  "components/GenerateSheet.vue",
  "components/GlobeScratchMap.vue",
  "components/IdeaCard.vue",
  "components/IdeasBucket.vue",
  "components/ImportFlightyModal.vue",
  "components/ItineraryReviewPanel.vue",
  "components/LayoverCard.vue",
  "components/NationalitySelector.vue",
  "components/Nav/Mobile.vue",
  "components/PassportHero.vue",
  "components/PassportManager.vue",
  "components/PassportRenewalPanel.vue",
  "components/PlaceSearchInput.vue",
  "components/PreTripBriefing.vue",
  "components/ProposalCard.vue",
  "components/ReservationTracker.vue",
  "components/ReviewFindingRow.vue",
  "components/ScratchMap.vue",
  "components/ToastHost.vue",
  "components/TripActivityLog.vue",
  "components/TripDetailTabs.vue",
  "components/TripMap.vue",
  "components/TripMembers.vue",
  "components/TripNotesPanel.vue",
  "components/TripOverview.vue",
  "components/TripOverviewMap.vue",
  "components/TripPickerModal.vue",
  "components/TripSettingsSheet.vue",
  "components/TripStats.vue",
  "components/VisaBadge.vue",
  "components/VisaChecker.vue",
  "layouts/app.vue",
  "layouts/default.vue",
  "pages/auth/error.vue",
  "pages/dashboard.vue",
  "pages/explore.vue",
  "pages/flights.vue",
  "pages/index.vue",
  "pages/oauth/consent.vue",
  "pages/passport.vue",
  "pages/recap/[year].vue",
  "pages/settings.vue",
  "pages/shared/[token].vue",
  "pages/sign-in.vue",
  "pages/trips/[id].vue",
  "pages/trips/new.vue",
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
