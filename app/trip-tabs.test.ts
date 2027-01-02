import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const read = (name: string) =>
  readFileSync(new URL(`./components/${name}.vue`, import.meta.url), "utf8")
const fn = (source: string, name: string) =>
  source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))?.[0] ?? ""

describe("the members card", () => {
  const members = read("TripMembers")

  it("names the person and the consequence before removing or revoking", () => {
    const remove = fn(members, "handleRemove")
    expect(remove).toContain("Remove ${name}?")
    expect(remove).toContain("Revoke the invite?")
    expect(remove).toContain('"Revoke invite"')
    expect(remove).toContain('"Remove member"')
  })

  it("says what each role can do where the role is picked", () => {
    expect(members).toContain("Editors can change the plan. Viewers can only look.")
  })

  it("confirms an invite and a role change went through", () => {
    expect(fn(members, "handleInvite")).toContain("toast.success(")
    expect(fn(members, "handleChangeRole")).toContain("toast.success(")
  })

  it("labels every field and every person's controls", () => {
    expect(members).toContain('aria-label="Email address"')
    expect(members).toContain('aria-label="Role"')
    expect(members).toContain(":aria-label=\"`Role for ${member.user?.name || 'this member'}`\"")
    expect(members).toContain(":label=\"`Remove ${member.user?.name || 'this member'}`\"")
  })

  it("puts focus back on the invite button when the form closes", () => {
    expect(fn(members, "closeInvite")).toContain("inviteButton.value?.focus()")
    expect(fn(members, "handleInvite")).toContain("closeInvite()")
  })

  it("offers a retry when the members can't be loaded", () => {
    expect(members).toContain("Couldn't load the members.")
    expect(members).toContain("useKeepLastLoaded(")
  })
})

describe("the activity log", () => {
  const log = read("TripActivityLog")

  it("pages with previous and next and says where you are, so it fits a phone", () => {
    expect(log).toContain('label="Previous page"')
    expect(log).toContain('label="Next page"')
    expect(log).toContain("Page {{ page }} of {{ totalPages }}")
    expect(log).not.toContain("visiblePages")
  })

  it("loads a page once, not once for the address and once by hand", () => {
    expect(fn(log, "goToPage")).not.toContain("refresh(")
  })

  it("does not call a failed load an empty log", () => {
    expect(log).toContain("Couldn't load the activity log.")
  })
})

describe("the trip summary", () => {
  it("does not offer viewers a price refresh the server would refuse", () => {
    const page = readFileSync(new URL("./pages/trips/[id].vue", import.meta.url), "utf8")
    expect(page.match(/<LazyTripOverview\n[\s\S]*?\/>/)?.[0]).toContain(':readonly="!canManage"')
    expect(read("TripOverview").match(/<TripStats\n[\s\S]*?\/>/)?.[0]).toContain(
      ':readonly="readonly"',
    )
    expect(read("TripStats")).toContain('v-if="!readonly && tripId && hasPlaceIdActivities"')
  })

  it("names the price refresh and reports it in a toast, in both layouts", () => {
    const refresh = readFileSync(
      new URL("./composables/useRefreshPrices.ts", import.meta.url),
      "utf8",
    )
    expect(refresh).toContain("toast.error(")
    for (const name of ["TripStats", "TripOverview"]) {
      const source = read(name)
      expect(source).toContain("Refresh prices")
      expect(source).toContain("useRefreshPrices(")
      expect(source).toContain('v-if="!readonly && tripId && hasPlaceIdActivities"')
      expect(source).not.toContain("setTimeout")
    }
  })
})

describe("the overview", () => {
  const overview = read("TripOverview")

  it("takes the hidden panel out of keyboard reach", () => {
    expect(overview).toContain(':inert="!sidebarOpen"')
  })

  it("says which day is picked, without a solid orange block", () => {
    expect(overview.match(/:aria-pressed="selectedDayId === day\.id"/g)?.length).toBe(2)
    expect(overview).not.toContain("--color-cta")
  })

  it("spells things out instead of using shorthand", () => {
    expect(overview).not.toContain(">D{{")
    expect(overview).not.toContain("~last year")
  })

  it("names the day's public holidays on phone and desktop", () => {
    const page = readFileSync(new URL("./pages/trips/[id].vue", import.meta.url), "utf8")
    expect(page.match(/<LazyTripOverview\n[\s\S]*?\/>/)?.[0]).toContain(':day-notes="dayNotes"')
    expect(overview.match(/in holidaysByDay\.get\(day\.id\)/g)?.length).toBe(2)
  })

  it("shows the day's weather and credits the source on phone and desktop", () => {
    expect(overview.match(/weatherByDate\.get\(day\.date\)/g)?.length).toBe(2)
    expect(overview.match(/Weather data by Open-Meteo/g)?.length).toBe(2)
    expect(overview).not.toContain("Weather from last year")
  })

  it("calls them stops, like the itinerary does", () => {
    expect(overview).not.toContain('"spots"')
  })

  it("keeps the picked day tinted under the pointer", () => {
    expect(overview).toContain(".ov-day-row-active:hover")
  })
})

describe("the travellers field in settings", () => {
  const sheet = read("TripSettingsSheet")

  it("shares one limit with the new trip form and the server", () => {
    const at = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
    expect(sheet).toContain('from "#shared/utils/party-size"')
    for (const path of [
      "./components/TripSettingsSheet.vue",
      "./utils/new-trip.ts",
      "../server/lib/party-size.ts",
    ]) {
      expect(at(path)).not.toMatch(/const PARTY_SIZE_MAX/)
    }
  })

  it("says why a number was not saved instead of putting the old one back", () => {
    const change = fn(sheet, "onPartySizeChange")
    expect(change).toContain("partySizeProblem.value = PARTY_SIZE_HINT")
    expect(change).not.toContain("input.value =")
    expect(sheet).toMatch(/id="prefPartySize"\s+v-model="partySizeDraft"/)
    expect(sheet).toMatch(/v-if="partySizeProblem"[\s\S]{0,80}role="alert"/)
  })
})
