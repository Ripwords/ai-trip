import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import assert from "node:assert/strict"

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const page = source("./pages/settings.vue")
const manager = source("./components/PassportManager.vue")
const form = source("./components/PassportForm.vue")
const calendar = source("./components/CalendarFeedSettings.vue")

describe("passports in settings", () => {
  it("lists passports first and opens the form from one button", () => {
    assert.ok(manager.indexOf("v-for=") < manager.indexOf("openForm = 'new'"))
    assert.equal(manager.match(/openForm = 'new'/g)?.length, 1)
  })

  it("has one form open at a time", () => {
    assert.match(manager, /const openForm = ref<string \| null>\(null\)/)
    assert.match(manager, /<div v-if="openForm === null" :class="[^"]*">\s*<AppButton/)
  })

  it("names the country before removing a passport", () => {
    assert.match(manager, /title: `Remove your \$\{name\} passport\?`/)
    assert.doesNotMatch(manager, /Are you sure/)
  })

  it("says so when a change fails", () => {
    assert.match(manager, /toast\.error\(`Couldn't remove your \$\{name\} passport/)
    assert.match(manager, /toast\.error\(`Couldn't make your \$\{name\} passport the default/)
    assert.match(form, /humanMessage\(/)
    assert.match(form, /role="alert"/)
  })

  it("offers another try when the list can't load", () => {
    assert.match(manager, /Couldn't load your passports\./)
    assert.match(manager, /@click="refresh\(\)">\s*Try again/)
  })
})

describe("the rest of settings", () => {
  it("does not offer to turn on a calendar feed whose state is unknown", () => {
    assert.ok(calendar.includes("Couldn't load your calendar link."))
    assert.ok(calendar.indexOf('v-if="!feed"') < calendar.indexOf("Turn on calendar feed\n"))
    assert.match(calendar, /v-else-if="!feed\.enabled"/)
  })

  it("offers another try when AI credits can't load", () => {
    assert.ok(page.includes("Couldn't load your AI credits."))
    assert.match(page, /Try again/)
  })
})
