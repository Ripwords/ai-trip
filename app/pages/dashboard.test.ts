import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const page = read("./dashboard.vue")
const template = page.slice(page.indexOf("<template>"))

const at = (needle: string) => {
  const index = template.indexOf(needle)
  assert.notEqual(index, -1, `${needle} is on the page`)
  return index
}

describe("Trips page", () => {
  it("reads today, next, trips, stats, recap in the order a screen reader meets them", () => {
    const order = ["<TodayCard", "<PreTripBriefing", 'id="your-trips"', "<PassportHero", "/recap/"]
    const positions = order.map(at)
    assert.deepEqual(
      positions,
      positions.toSorted((a, b) => a - b),
    )
    assert.doesNotMatch(template, /\border-\d\b/)
  })

  it("is called Trips", () => {
    assert.match(page, /title: "Trips"/)
    assert.match(template, /<h1[^>]*>Trips<\/h1>/)
  })

  it("says when trips could not load, before it can say there are none", () => {
    assert.ok(at("Couldn't load your trips.") < at("Plan your first trip"))
    assert.match(template, /Try again/)
  })

  it("offers a new user one way to start", () => {
    assert.match(template, /v-if="trips\?\.length"[\s\S]{0,200}New trip/)
    assert.equal(template.match(/Plan a trip/g)?.length, 1)
  })

  it("shows stats only once there is something to count", () => {
    assert.match(template, /<PassportHero\s+v-if="hasStats"/)
  })

  it("offers Delete only to the owner, and says when it fails", () => {
    assert.match(template, /v-if="trip\._role === 'owner'"/)
    assert.match(page, /Couldn't delete/)
    assert.doesNotMatch(page, /console\.error\("Failed to delete/)
  })

  it("makes New trip the main button only when no today card is showing", () => {
    assert.match(template, /:look="card \? 'secondary' : 'primary'"/)
  })
})
