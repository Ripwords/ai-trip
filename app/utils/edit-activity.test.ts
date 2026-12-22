import { describe, expect, it } from "bun:test"
import { checkStopForm, stopForm } from "./edit-activity"

const stop = {
  name: "Senso-ji",
  description: null,
  suggestedTime: "9:00",
  estimatedDurationMinutes: 60,
  costEstimate: "12.50",
  notes: "Bring cash",
  locked: false,
}
const edit = (changes: Partial<ReturnType<typeof stopForm>>, from = stop) => {
  const form = stopForm(from, "day-1")
  return checkStopForm(form, { ...form, ...changes })
}

describe("editing a stop", () => {
  it("fills the time field in the form the browser accepts", () => {
    expect(stopForm(stop, "day-1").time).toBe("09:00")
    expect(stopForm({ ...stop, suggestedTime: "Morning" }, "day-1").time).toBe("")
  })

  it("sends nothing when nothing changed, not even a time it cannot show", () => {
    expect(edit({})).toEqual({ ok: true, changes: {}, toDayId: null })
    expect(edit({}, { ...stop, suggestedTime: "Morning" })).toMatchObject({ changes: {} })
  })

  it("sends a pin only when it is switched", () => {
    expect(edit({ pinned: true })).toMatchObject({ changes: { locked: true } })
    expect(edit({ pinned: true }, { ...stop, locked: true })).toMatchObject({ changes: {} })
    expect(edit({ pinned: false }, { ...stop, locked: true })).toMatchObject({
      changes: { locked: false },
    })
  })

  it("sends only what changed, and clears what was emptied", () => {
    expect(edit({ time: "10:30", notes: "  " })).toEqual({
      ok: true,
      changes: { suggestedTime: "10:30", notes: null },
      toDayId: null,
    })
    expect(edit({ duration: "" })).toMatchObject({ changes: { estimatedDurationMinutes: null } })
  })

  it("reports a new day apart from the other changes", () => {
    expect(edit({ dayId: "day-2" })).toEqual({ ok: true, changes: {}, toDayId: "day-2" })
  })

  it("names the field to fix", () => {
    expect(edit({ name: " " })).toMatchObject({ ok: false, field: "name" })
    expect(edit({ duration: 0 })).toMatchObject({ ok: false, field: "duration" })
    expect(edit({ duration: 1.5 })).toMatchObject({ ok: false, field: "duration" })
    expect(edit({ cost: "about 20" })).toMatchObject({ ok: false, field: "cost" })
    expect(edit({ cost: "-5" })).toMatchObject({ ok: false, field: "cost" })
  })

  it("reads a cost typed with thousands separators", () => {
    expect(edit({ cost: "1,500" })).toMatchObject({ changes: { costEstimate: "1500" } })
  })
})
