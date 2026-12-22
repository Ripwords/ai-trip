import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const dock = read("./components/AiDock.vue")
const page = read("./pages/trips/[id].vue")
const toasts = read("./components/ToastHost.vue")

describe("the AI panel", () => {
  it("names the day it is about, on the button and in the heading", () => {
    expect(dock).toContain(':aria-label="`Ask about ${dayName}`"')
    expect(dock).toContain("Planning {{ dayName }}")
    expect(dock).not.toContain("From your planner")
    expect(page).toContain(':day-name="dayLabels[activeDay.id]')
  })

  it("leaves the Add button uncovered at every width", () => {
    expect(dock).toContain('Ask<span class="hidden sm:inline"> about {{ dayName }}</span>')
    expect(page).toContain('class="mr-25 pointer-events-none flex sm:static sm:mr-46 lg:mr-0"')
  })

  it("writes errors in normal case", () => {
    expect(dock).not.toContain("text-transform: uppercase")
  })

  it("has no text smaller than 14 px", () => {
    expect(dock).not.toMatch(/\btext-xs\b|text-\[1[0-3]px\]/)
    expect(dock).not.toMatch(/font-size:\s*(?:[0-9]|1[0-3])px/)
  })

  it("announces a finished reply once instead of reading it as it streams", () => {
    expect(dock).toMatch(/role="log"\s+aria-live="off"/)
    expect(dock.match(/aria-live="polite"/g)).toHaveLength(1)
    expect(dock).toContain("{{ announcement }}")
  })

  it("puts focus back on its button when closed", () => {
    expect(dock).toContain('ref="fabEl"')
    expect(dock).toContain("fabEl.value?.focus({ preventScroll: true })")
  })

  it("keeps focus in the panel when a card's buttons go away", () => {
    expect(dock).toMatch(
      /m\.proposalStates,\s*m\.proposalUndone\]\)\),\s*keepFocus,\s*\{ flush: "post" \}/,
    )
  })

  it("moves focus on when the card in use has just been hidden", () => {
    const keep = dock.match(/function keepFocus\(\)[\s\S]*?\n}/)?.[0] ?? ""
    expect(keep).toContain("active.getClientRects().length === 0")
  })

  it("says what thinking longer costs in words", () => {
    expect(dock).not.toContain("3×")
    expect(dock).toContain("3 credits per message")
  })

  it("sends a short request for Optimize route", () => {
    expect(page).toContain("Optimize the route for ${")
    expect(page).not.toContain("remove any back-and-forth")
  })

  it("keeps messages clear of the panel and its button on a desktop", () => {
    expect(toasts).toContain("sm:left-4")
    expect(toasts).toContain("sm:bottom-20")
    expect(toasts).not.toContain("sm:right-4")
  })

  it("sits under every dialog, so it never covers a dialog's buttons", () => {
    const layer = (source: string, opener: RegExp) => Number(source.match(opener)?.[1])
    const panel = layer(dock, /class="dock-sheet[^"]*z-\[(\d+)\]/)
    for (const name of ["AddActivityModal", "EditActivityModal", "GenerateSheet"]) {
      const dialog = layer(read(`./components/${name}.vue`), /class="fixed inset-0 z-\[(\d+)\]/)
      expect(dialog, name).toBeGreaterThan(panel)
    }
  })
})
