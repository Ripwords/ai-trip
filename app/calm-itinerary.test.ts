import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

describe("the plan is the loudest thing on the itinerary", () => {
  it("keeps month changes on the date buttons on phones and above them on wider screens", () => {
    const strip = read("./components/DayStrip.vue")
    const [before, button] = strip.split("<button")
    expect(before).toMatch(/v-if="day.month"[^>]*hidden[^>]*sm:block/)
    expect(button).toMatch(/day.number[\s\S]*v-if="day.month"[^>]*sm:hidden/)
    expect(button).toContain(':aria-label="day.label"')
  })

  it("keeps the drafting bar and both scroll destinations clear of the trip header", () => {
    const layout = read("./layouts/app.vue")
    const trip = read("./pages/trips/[id].vue")
    expect(trip).toContain("compactHeader: true")
    expect(layout).toContain("route.meta.compactHeader")
    expect(layout).toContain("env(safe-area-inset-top")
    expect(layout).toContain("--app-header-offset:")
    expect(read("./components/GenerateBar.vue")).toContain("top-[var(--app-header-offset,5rem)]")
    expect(trip).toContain("scroll-mt-[var(--app-header-offset,5rem)]")
    expect(read("./components/AccommodationSection.vue")).toContain(
      "scroll-mt-[calc(var(--app-header-offset,5rem)+1rem)]",
    )
  })

  it("tints the chosen day rather than filling it", () => {
    const strip = read("./components/DayStrip.vue")
    expect(strip).not.toContain("bg-cta")
    expect(strip).toContain("border-terra-400 bg-terra-50 text-terra-700")
  })

  it("keeps the add button small, neutral and off the stops on larger screens", () => {
    const page = read("./pages/trips/[id].vue")
    const end = page.indexOf("Add to {{ dayLabel(activeDay.date) }}")
    const block = page.slice(page.lastIndexOf("<div", end), end)
    expect(block).toContain("sm:static")
    expect(block).not.toMatch(/bg-cta|look="primary"|w-full|\bblock$/m)
  })
})

describe("the expense form", () => {
  it("sends the amount as text, which is all the server accepts", () => {
    expect(read("./components/ExpenseTracker.vue")).toContain("amount: String(formAmount.value)")
  })
})
