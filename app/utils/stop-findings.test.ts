import { describe, expect, it } from "bun:test"
import type { ReviewFinding } from "~/types/review"
import {
  daySignature,
  findingForStop,
  findingKey,
  fixRequest,
  groupFindings,
  saysOverlap,
  stillHidden,
  stopLine,
} from "./stop-findings"

const NONE: ReadonlySet<string> = new Set()

const finding = (over: Partial<ReviewFinding> = {}): ReviewFinding => ({
  id: `${over.dayId ?? "d2"}:${over.code ?? "venue-closed-on-day"}`,
  code: "venue-closed-on-day",
  severity: "critical",
  title: "Venue is closed that day",
  message: "Ghibli Museum is scheduled on Monday, but it's closed that day.",
  recommendation: "Move it.",
  dayId: "d2",
  dayNumber: 2,
  activityIds: ["s1"],
  ...over,
})

const stop = (id: string, suggestedTime: string | null = "10:00") => ({
  id,
  placeId: `p-${id}`,
  suggestedTime,
  estimatedDurationMinutes: 60,
})

describe("findingForStop", () => {
  it("shows the worst problem, whatever order they arrive in", () => {
    const late = finding({ code: "late-ending", severity: "warning" })
    const closed = finding()
    expect(findingForStop([late, closed], "s1", NONE)).toBe(closed)
    expect(findingForStop([closed, late], "s1", NONE)).toBe(closed)
  })

  it("keeps suggestions off the stops", () => {
    const f = finding({ code: "backtracking-route", severity: "suggestion" })
    expect(findingForStop([f], "s1", NONE)).toBeNull()
  })

  it("says a problem between two stops once, on the later one", () => {
    for (const code of [
      "activity-overlap",
      "insufficient-transfer-time",
      "activities-out-of-order",
      "long-travel-segment",
      "duplicate-place",
    ]) {
      const f = finding({ code, activityIds: ["s1", "s2"] })
      expect(findingForStop([f], "s1", NONE)).toBeNull()
      expect(findingForStop([f], "s2", NONE)).toBe(f)
    }
  })

  it("words a tight landing or departure as tight, not as missed", () => {
    const line = (code: string) => stopLine(finding({ code }), "2027-01-10")
    expect(line("activity-soon-after-flight-arrival")).toBe("Tight after your flight lands")
    expect(line("activity-close-to-flight-departure")).toBe("Tight before your flight leaves")
  })

  it("marks every stop that starts before the flight lands", () => {
    const f = finding({ code: "activity-before-flight-arrival", activityIds: ["s1", "s2"] })
    expect(findingForStop([f], "s1", NONE)).toBe(f)
    expect(findingForStop([f], "s2", NONE)).toBe(f)
  })

  it("doesn't repeat what the card already asks for", () => {
    for (const code of ["missing-activity-time", "missing-activity-duration"]) {
      expect(findingForStop([finding({ code, severity: "warning" })], "s1", NONE)).toBeNull()
    }
  })

  it("shows the next problem when the worst is hidden", () => {
    const late = finding({ code: "late-ending", severity: "warning" })
    const closed = finding()
    const hidden = new Set([findingKey(closed, "s1")])
    expect(findingForStop([late, closed], "s1", hidden)).toBe(late)
    expect(findingForStop([closed], "s1", hidden)).toBeNull()
  })
})

describe("hiding", () => {
  const day = { id: "d2", activities: [stop("s1"), stop("s2")] }
  const key = findingKey(finding(), "s1")
  const stored = { [key]: daySignature(day) }

  it("lasts while the day stays the same", () => {
    expect([...stillHidden(stored, [structuredClone(day)])]).toEqual([key])
  })

  it("ends when a stop is moved, retimed, added or removed", () => {
    const [s1, s2] = day.activities as [ReturnType<typeof stop>, ReturnType<typeof stop>]
    for (const activities of [[s2, s1], [stop("s1", "11:00"), s2], [s1, s2, stop("s3")], [s1]]) {
      expect(stillHidden(stored, [{ id: "d2", activities }]).size).toBe(0)
    }
  })

  it("ignores changes to other days, and forgets deleted ones", () => {
    expect(stillHidden(stored, [{ id: "d1", activities: [] }, day]).size).toBe(1)
    expect(stillHidden(stored, [{ id: "d1", activities: [] }]).size).toBe(0)
  })
})

describe("groupFindings", () => {
  const noStay = (n: number) =>
    finding({
      code: "missing-start-point",
      severity: "warning",
      dayId: `d${n}`,
      dayNumber: n,
      activityIds: undefined,
    })
  const unmapped = (n: number) =>
    finding({
      code: "missing-accommodation-coordinates",
      severity: "warning",
      dayId: `d${n}`,
      dayNumber: n,
      stayDayId: "d1",
      activityIds: undefined,
    })

  it("says no stay and an unmapped stay once each, with their days", () => {
    const { trip, days } = groupFindings([
      noStay(5),
      noStay(3),
      unmapped(2),
      unmapped(1),
      noStay(4),
    ])
    expect(trip.map((t) => t.days)).toEqual(["Days 3, 4 and 5", "Days 1 and 2"])
    expect(trip[0]!.finding.dayId).toBe("d3")
    expect(trip[0]!.title).toBe("No place to start from")
    expect(trip[1]!.title).toBe("Your stay isn't on the map")
    expect(days).toEqual([])
  })

  it("lists the days in order, worst problem first", () => {
    const lunch = finding({ code: "missing-lunch", severity: "suggestion" })
    const early = finding({ code: "late-ending", severity: "warning", dayId: "d1", dayNumber: 1 })
    const { trip, days } = groupFindings([lunch, finding(), early])
    expect(trip).toEqual([])
    expect(days.map((d) => [d.dayNumber, d.findings.map((f) => f.code)])).toEqual([
      [1, ["late-ending"]],
      [2, ["venue-closed-on-day", "missing-lunch"]],
    ])
  })
})

describe("fixRequest", () => {
  it("reads like something the traveler would type", () => {
    expect(fixRequest(finding())).toBe(
      "Ghibli Museum is scheduled on Monday, but it's closed that day. How could we fix this on Day 2?",
    )
  })
})

describe("a public holiday", () => {
  it("is said once on the day, so it never covers a stop's own problem", () => {
    const holiday = finding({ code: "public-holiday", severity: "warning", activityIds: ["s1"] })
    const late = finding({ code: "late-ending", severity: "warning", activityIds: ["s1"] })
    expect(findingForStop([holiday], "s1", new Set())).toBeNull()
    expect(findingForStop([holiday, late], "s1", new Set())?.code).toBe("late-ending")
  })
})

describe("stopLine", () => {
  it("is short enough for the stop and talks about that stop", () => {
    expect(stopLine(finding(), "2027-01-11")).toBe("Closed on Mondays")
    expect(stopLine(finding({ code: "activity-overlap" }), "2027-01-11")).toBe(
      "Starts before the stop above has finished",
    )
    expect(
      stopLine(
        finding({ code: "activity-outside-opening-hours", title: "Runs past closing time" }),
        "2027-01-11",
      ),
    ).toBe("Runs past closing time")
  })
})

describe("saysOverlap", () => {
  it("is true only for the stop that starts too early", () => {
    const f = finding({ code: "activity-overlap", activityIds: ["s1", "s2"] })
    expect(saysOverlap([f], "s2")).toBe(true)
    expect(saysOverlap([f], "s1")).toBe(false)
    expect(saysOverlap([finding({ activityIds: ["s2"] })], "s2")).toBe(false)
  })
})
