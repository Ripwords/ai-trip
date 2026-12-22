import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

describe("the plan is the loudest thing on the itinerary", () => {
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
