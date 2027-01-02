import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")

const page = read("./pages/trips/[id].vue")
const tabs = read("./components/TripDetailTabs.vue")
const dock = read("./components/AiDock.vue")

describe("trip page default tab (U2)", () => {
  it("opens on the itinerary, the primary task", () => {
    assert.ok(
      /const activeTab = ref<TabValue>\("itinerary"\)/.test(page),
      "default tab is not itinerary",
    )
  })

  it("lists the default tab first in the tab bar", () => {
    const first = tabs.match(/primaryTabs = \[\s*\{ value: "(\w+)"/)
    assert.equal(first?.[1], "itinerary")
  })
})

describe("whole-trip generation is named for what it does (U1)", () => {
  it("labels the dock chip as the whole trip, not a day", () => {
    assert.ok(!/Generate full day/.test(dock), "dock still says 'Generate full day'")
    assert.ok(/label: "Generate whole trip"/.test(dock), "dock chip is not 'Generate whole trip'")
  })

  it("offers it beside adding a place yourself, which leads, while no day has activities", () => {
    const block = page.match(
      /<template v-if="!hasActivities && canManage" #empty>[\s\S]*?<\/section>/,
    )
    assert.ok(block, "no empty-itinerary state on the page")
    const [first, second] = block[0].match(/<AppButton[\s\S]*?<\/AppButton>/g) ?? []
    assert.match(first ?? "", /handleAddActivity\(activeDay\.id\)[\s\S]*Add a place/)
    assert.match(first ?? "", /look="primary"/)
    assert.match(second ?? "", /handleGenerateFullItinerary[\s\S]*Let AI draft the trip/)
    assert.doesNotMatch(second ?? "", /look="primary"/)
  })
})

describe("undoing an added draft", () => {
  it("saves it as waiting before offering it again, so adding it is not refused", () => {
    const undo = page.slice(page.indexOf("async function markUndone("))
    const save = undo.indexOf('saveCardState(message.id, proposal.id, "pending")')
    assert.ok(save > -1)
    assert.ok(undo.indexOf("withCardUndone(") > save)
    assert.doesNotMatch(page, /(?<!await |function )markUndone\(/)
  })
})

describe("the trip header's menus", () => {
  const popover = readFileSync(new URL("./components/PopoverButton.vue", import.meta.url), "utf8")
  const tabs = readFileSync(new URL("./components/TripDetailTabs.vue", import.meta.url), "utf8")

  it("close on Escape, and put focus back on the button that opened them", () => {
    assert.match(popover, /@keydown\.esc="onEscape"/)
    assert.match(popover, /opener\.value\?\.focus\(\)/)
    assert.match(tabs, /@keydown\.esc/)
  })

  it("stop listening to the page once the trip is closed", () => {
    assert.match(popover, /removeEventListener\("pointerdown"/)
    assert.doesNotMatch(page, /document\.addEventListener\("click"/)
  })

  it("keep one share button whether or not the trip is shared, so focus survives the change", () => {
    assert.equal(page.match(/showShareSheet = true/g)?.length, 1)
    assert.match(page, /:label="shareActive \? 'Share options' : 'Share a link'"/)
  })

  it("call the list of trips by its name", () => {
    assert.doesNotMatch(page, /Back to dashboard/)
    assert.equal(page.match(/Back to my trips/g)?.length, 2)
  })
})

describe("a trip page that can't load something", () => {
  const today = read("./components/TodayCard.vue")

  it("only says a trip is not found when the server said so", () => {
    assert.match(page, /tripGone \? "Trip not found\." : "Couldn't load this trip\."/)
    assert.match(page, /v-if="!tripGone"[\s\S]{0,120}@click="refresh\(\)"/)
  })

  it("does not call failed flights or expenses empty", () => {
    assert.match(page, /v-if="flightsError && !tripFlights"/)
    assert.match(page, /v-if="expensesFailed"/)
    assert.match(page, /Couldn't load this trip's flights\./)
    assert.match(page, /Couldn't load this trip's expenses\./)
  })

  it("keeps the last flights and totals when a refresh fails", () => {
    assert.match(page, /useKeepLastLoaded\(tripFlights, flightsError/)
    assert.match(page, /useKeepLastLoaded\(expenseSummary, summaryError/)
  })

  it("opens on the plan from Open today, whatever tab was open last", () => {
    assert.match(today, /sessionStorage\.setItem\(`trip-\$\{card\.tripId\}-tab`, "itinerary"\)/)
    assert.match(today, /@click="openOnPlan"/)
  })
})
