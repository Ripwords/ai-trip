import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const source = readFileSync(new URL("./components/ReservationTracker.vue", import.meta.url), "utf8")
const fn = (name: string) =>
  source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))?.[0] ?? ""

describe("the bookings tab", () => {
  it("offers no Delete on a booking the itinerary owns, because the server refuses it", () => {
    expect(source).toMatch(/<AppButton\s+v-if="!isDerivedBooking\(r\)"[^>]*look="quiet-danger"/)
    expect(source).toContain("Edit in itinerary")
  })

  it("names the booking in its buttons and in the delete dialog", () => {
    expect(fn("deleteReservation")).toContain("Delete ${r.name}?")
    expect(source).toContain(':label="`Edit ${r.name}`"')
    expect(source).toContain(':label="`Delete ${r.name}`"')
  })

  it("saves once, says so, and gives focus back", () => {
    const submit = fn("submitReservation")
    expect(submit).toContain("saving.value) return")
    expect(submit).toContain("toast.success(")
    expect(fn("closeForm")).toContain("focus()")
  })

  it("labels every field", () => {
    for (const label of ["Type", "Status", "Name", "Provider", "Amount", "Notes"])
      expect(source).toMatch(new RegExp(`>\\s*${label}\\b`))
    expect(source.match(/<(input|select|textarea)\b/g)?.length).toBe(
      source.match(/<label\b/g)?.length,
    )
  })

  it("calls them bookings, like the tab, and offers a retry", () => {
    const template = source.slice(source.indexOf("<template>"))
    expect(template).not.toMatch(/>\s*(No )?[Rr]eservations?\b|aria-label="[^"]*reservation/)
    expect(source).toContain("Couldn't load the bookings.")
  })

  it("keeps focus on the tab after a delete, and passes on the server's reason", () => {
    expect(fn("deleteReservation")).toContain("getElementById(addButtonId)?.focus()")
    expect(source.match(/toast\.error\(reason\(e, /g)).toHaveLength(2)
  })
})
