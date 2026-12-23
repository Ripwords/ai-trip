import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const source = (path: string) => {
  try {
    return readFileSync(new URL(path, import.meta.url), "utf8")
  } catch {
    return ""
  }
}
const page = source("./pages/trips/[id].vue")
const sheet = source("./components/GenerateSheet.vue")
const bar = source("./components/GenerateBar.vue")
const tag = (name: string) => page.match(new RegExp(`<${name}\\b[\\s\\S]*?/>`))?.[0] ?? ""

describe("Generate on the trip page", () => {
  it("keeps the sheet and the bar from viewers", () => {
    expect(/v-if="[^"]*!isViewer/.test(tag("LazyGenerateSheet"))).toBe(true)
    expect(/v-if="[^"]*!isViewer/.test(tag("GenerateBar"))).toBe(true)
  })

  it("leaves the plan editable while days are drafted", () => {
    const opener = page.match(/function handleGenerateFullItinerary[\s\S]*?\n}/)?.[0] ?? ""
    expect(opener).toContain("openGenerate(")
    expect(opener.includes("aiMutating")).toBe(false)
  })

  it("gets the AI panel off the progress bar, on every screen size, once drafting starts", () => {
    const starter = page.match(/function handleDraftDays[\s\S]*?\n}/)?.[0] ?? ""
    expect(
      source("./components/AiDock.vue").match(/function tuckAway[\s\S]*?\n}/)?.[0],
    ).not.toContain("isCompact")
    expect(starter.indexOf("tuckAway()") > -1).toBe(true)
    expect(starter.indexOf("tuckAway()") < starter.indexOf("draftDays()")).toBe(true)
  })

  it("says once that everything was undone, not once per day", () => {
    const undo = page.match(/async function undoGroup[\s\S]*?\n}/)?.[0] ?? ""
    expect(/handleUndoProposal\(p, \{ quiet: true \}\)/.test(undo)).toBe(true)
    expect(undo.match(/toastSuccess\(/g)?.length).toBe(1)
  })

  it("marks waiting drafts on the day strip", () => {
    expect(tag("DayStrip")).toContain(":draft-day-ids")
  })
})

describe("the outline sheet", () => {
  it("writes the cost beside each button", () => {
    expect(sheet).toContain("Write the outline")
    expect(sheet).toContain("draftCost(")
  })

  it("names each day's tick and theme for screen readers", () => {
    expect(sheet).toContain(':aria-label="`Draft Day ${row.dayNumber}`"')
    expect(sheet).toContain(':aria-label="`Theme for Day ${row.dayNumber}`"')
  })
})

describe("the drafting bar", () => {
  it("announces progress without re-reading its buttons", () => {
    const live = bar.match(/<(\w+)[^>]*role="status"[\s\S]*?<\/\1>/)?.[0] ?? ""
    expect(live.length > 0).toBe(true)
    expect(live.includes("<button")).toBe(false)
  })

  it("offers cancel, retry, review and keep all", () => {
    for (const event of ["cancel", "retry", "review", "keepAll", "dismiss"]) {
      expect(bar).toContain(`emit('${event}')`)
    }
  })
})

describe("the limits Generate runs into", () => {
  it("allows a day's draft every five seconds, the pace of one long trip", () => {
    const config = source("../nuxt.config.ts")
    const rule = config.match(/"\/api\/trips\/\*\/days\/\*\/ai"[\s\S]*?tokensPerInterval: (\d+)/)
    expect(Number(rule?.[1])).toBeGreaterThanOrEqual(12)
  })

  it("marks spent credits so they can't be mistaken for a rate limit", () => {
    expect(source("../server/utils/ai-limits.ts")).toContain('data: { code: "out-of-credits" }')
  })
})
