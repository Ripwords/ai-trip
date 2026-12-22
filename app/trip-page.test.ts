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
      /<template v-if="!hasActivities && !isViewer" #empty>[\s\S]*?<\/section>/,
    )
    assert.ok(block, "no empty-itinerary state on the page")
    const [first, second] = block[0].match(/<button[\s\S]*?<\/button>/g) ?? []
    assert.match(first ?? "", /handleAddActivity\(activeDay\.id\)[\s\S]*Add a place/)
    assert.match(first ?? "", /bg-cta/)
    assert.match(second ?? "", /handleGenerateFullItinerary[\s\S]*Let AI draft the trip/)
    assert.doesNotMatch(second ?? "", /bg-cta/)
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
