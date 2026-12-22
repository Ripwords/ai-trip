import { expect, it } from "bun:test"
import type { Proposal } from "../../shared/utils/discuss-sse"
import { draftedDayStops, draftedStops } from "./drafted-stops"

function draft(id: string, dayId: string): Proposal {
  const activities = [{ name: id, type: "cafe" }]
  return { id, dayId, summary: "", draft: true, kind: "add-activities", payload: { activities } }
}

const row = (id: string, dayId: string, state: "pending" | "dismissed" = "pending") => ({
  id: `m-${id}`,
  proposals: [draft(id, dayId)],
  proposalStates: { [id]: { state, superseded: false } },
})

it("lists what is waiting on other days, so a new draft doesn't repeat it", () => {
  const rows = [row("Kosoan", "d1"), row("Bear Pond", "d2"), row("Fuglen", "d3", "dismissed")]
  expect(draftedStops(rows, "d2")).toEqual([{ name: "Kosoan", type: "cafe" }])
})

it("names the stops waiting on each day that has a draft", () => {
  const rows = [row("Kosoan", "d1"), row("Fuglen", "d3", "dismissed")]
  expect(draftedDayStops(rows)).toEqual(new Map([["d1", ["Kosoan"]]]))
})
