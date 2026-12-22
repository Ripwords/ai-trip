import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")
const page = read("./pages/flights.vue")
const form = read("./components/AddFlightForm.vue")
const card = read("./components/FlightCard.vue")
const picker = read("./components/TripPickerModal.vue")
const importer = read("./components/ImportFlightyModal.vue")
const layover = read("./components/LayoverCard.vue")
const tripPage = read("./pages/trips/[id].vue")

describe("missing flight facts are left out", () => {
  it("has no placeholder airports or times anywhere in the app", () => {
    const root = fileURLToPath(new URL(".", import.meta.url))
    const offending = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(vue|ts)$/.test(file) && !file.endsWith(".test.ts"))
      .filter((file) =>
        /\?\?\?|--:--|Unknown Airline/.test(readFileSync(`${root}/${file}`, "utf8")),
      )
    assert.deepEqual(offending, [])
  })
})

describe("flights page states", () => {
  it("offers a retry when the list fails, before any empty state", () => {
    const failed = page.indexOf("Couldn't load your flights.")
    assert.ok(failed > 0)
    assert.ok(failed < page.indexOf("No flights yet"))
    assert.match(page, /flightsError && !flights/)
  })

  it("keeps the list on screen while it refreshes", () => {
    assert.match(page, /<SkeletonFlights v-else-if="!flights"/)
    assert.match(page, /useKeepLastLoaded\(flights/)
  })

  it("names the flight before deleting it, on both pages", () => {
    assert.match(page, /deleteFlightPrompt\(/)
    assert.match(tripPage, /deleteFlightPrompt\(/)
  })

  it("mounts one trip picker, not one per card", () => {
    assert.match(page, /<TripPickerModal/)
    assert.doesNotMatch(card, /TripPickerModal/)
  })
})

describe("adding a flight", () => {
  it("shows the server's own reason beside the form", () => {
    assert.match(form, /humanMessage\(\s*\(e as [^)]*\)\.data\?\.message/)
    assert.match(form, /role="alert"/)
  })

  it("says what was added and goes back to the number", () => {
    assert.match(form, /toast\.success\(`\$\{added\} added/)
    assert.match(form, /numberInput\.value\?\.focus\(\)/)
  })
})

describe("trip picker", () => {
  it("tells failed, loading and empty apart", () => {
    assert.match(picker, /Couldn't load your trips\./)
    assert.match(picker, /Loading your trips/)
    assert.match(picker, /No trips yet/)
    assert.match(picker, /Plan a trip/)
  })

  it("shows the search box only when there are trips to search", () => {
    assert.match(picker, /v-if="offered\.length > 6"/)
  })
})

describe("flighty import", () => {
  it("keeps the file input reachable by keyboard", () => {
    assert.doesNotMatch(importer, /class="hidden"/)
  })

  it("never writes (s)", () => {
    assert.doesNotMatch(importer, /\(s\)/)
  })
})

describe("layover tips", () => {
  it("can be asked for again after a failure", () => {
    assert.match(layover, /Try again/)
  })
})
