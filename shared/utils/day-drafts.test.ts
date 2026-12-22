import { describe, expect, it } from "bun:test"
import type { Proposal } from "./discuss-sse"
import { latestDrafts, type DraftMessage } from "./day-drafts"

const draft = (id: string, dayId = "d1", isDraft = true): Proposal => ({
  id,
  dayId,
  summary: "",
  draft: isDraft,
  kind: "add-activities",
  payload: { activities: [{ name: id, suggestedTime: "10:00" }] },
})

const message = (id: string, proposals: Proposal[], rest: Partial<DraftMessage> = {}) => ({
  id,
  proposals,
  ...rest,
})

describe("latestDrafts", () => {
  it("finds the draft waiting on each day", () => {
    const found = latestDrafts([message("m1", [draft("a")]), message("m2", [draft("b", "d2")])])
    expect([...found].map(([day, d]) => [day, d.messageId, d.proposal.id])).toEqual([
      ["d1", "m1", "a"],
      ["d2", "m2", "b"],
    ])
  })

  it("shows only the newest one, and brings none back once that is decided", () => {
    const older = message("m1", [draft("a")])
    expect(latestDrafts([older, message("m2", [draft("b")])]).get("d1")?.proposal.id).toBe("b")
    for (const state of ["applied", "dismissed"] as const) {
      const newer = message("m2", [draft("b")], { proposalStates: { b: state } })
      expect(latestDrafts([older, newer]).size).toBe(0)
    }
  })

  it("leaves out chat suggestions and drafts for a day that has gone", () => {
    expect(latestDrafts([message("m1", [draft("a", "d1", false)])]).size).toBe(0)
    expect(
      latestDrafts([message("m1", [draft("a")], { proposalSuperseded: { a: true } })]).size,
    ).toBe(0)
  })
})
