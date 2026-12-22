import { beforeEach, describe, expect, it } from "bun:test"
import type { Proposal } from "#shared/utils/discuss-sse"
import { useGenerateFullItinerary } from "./useGenerateFullItinerary"

type FetchCall = { url: string; method: string; body: Record<string, unknown> }
type FetchOptions = { method?: string; body?: Record<string, unknown> }

const calls: FetchCall[] = []
const waits: number[] = []
let onWait: () => void = () => {}
let onStart: () => unknown
let onPeek: () => unknown
let onDay: (dayId: string, body: Record<string, unknown>) => unknown

const EMPTY = ["d1", "d3", "d4"]

const outline = {
  days: [
    {
      dayId: "d1",
      dayNumber: 1,
      theme: "Easy arrival",
      focusArea: "Gion",
      mustInclude: ["Nishiki Market"],
      guidance: "One bite only.",
    },
    {
      dayId: "d3",
      dayNumber: 3,
      theme: "Temples and tea",
      focusArea: "Higashiyama",
      mustInclude: [],
      guidance: "Start at 10:00.",
    },
  ],
  avoidRepeats: ["Fushimi Inari"],
}

const REMAINING = [
  { dayId: "d1", dayNumber: 1 },
  { dayId: "d3", dayNumber: 3 },
  { dayId: "d4", dayNumber: 4 },
]

const usage = (remaining: number) => ({ used: 100 - remaining, limit: 100, remaining })
const started = (over: Record<string, unknown> = {}) => ({
  runId: "run-1",
  mode: "outline",
  outline,
  days: [],
  remaining: REMAINING,
  summary: { total: 3, generated: 0, failed: 0, remaining: 3, creditsCharged: 1 },
  resumed: false,
  aiUsage: usage(9),
  ...over,
})
const httpError = (statusCode: number) =>
  Object.assign(new Error(`HTTP ${statusCode}`), { statusCode })
const outOfCredits = () =>
  Object.assign(httpError(429), { data: { data: { code: "out-of-credits" } } })
const proposal = (dayId: string): Proposal => ({
  id: `p-${dayId}`,
  dayId,
  summary: "",
  draft: true,
  kind: "add-activities",
  payload: { activities: [] },
})
const drafted = (dayId: string) => ({
  proposal: proposal(dayId),
  messageId: `m-${dayId}`,
  message: "Drafted",
})

Object.assign(globalThis, {
  $fetch: async (url: string, opts: FetchOptions = {}) => {
    calls.push({ url, method: opts.method ?? "GET", body: opts.body ?? {} })
    if (!url.endsWith("/generation-run")) return onDay(url.split("/")[5]!, opts.body ?? {})
    return opts.method === "POST" ? onStart() : onPeek()
  },
})

beforeEach(() => {
  calls.length = 0
  waits.length = 0
  onWait = () => {}
  onPeek = () => ({ run: null, aiUsage: usage(10) })
  onStart = () => started()
  onDay = drafted
})

const dayCalls = () => calls.filter((c) => c.url.includes("/days/"))
const starts = () => calls.filter((c) => c.method === "POST" && c.url.endsWith("/generation-run"))

const arrived: string[] = []
function setup(
  keepDraft: (dayId: string) => Promise<"kept" | "failed" | "gone"> = async () => "kept",
) {
  arrived.length = 0
  return useGenerateFullItinerary("t1", {
    onDraft: (d) => arrived.push(d.proposal.dayId),
    keepDraft,
    wait: async (ms) => {
      waits.push(ms)
      onWait()
    },
  })
}
async function outlined(...args: Parameters<typeof setup>) {
  const gen = setup(...args)
  await gen.open(EMPTY)
  await gen.start()
  return gen
}

describe("opening Generate", () => {
  it("only looks, and says what the outline would cost, before anything is bought", async () => {
    const gen = setup()
    await gen.open(EMPTY)
    expect(gen.sheetOpen.value).toBe(true)
    expect(gen.offer.value).toBe("buy")
    expect(gen.creditsRemaining.value).toBe(10)
    expect(gen.phase.value).toBe("idle")
    expect(starts()).toEqual([])
  })

  it("goes straight to the outline when it is already paid for", async () => {
    onPeek = () => ({ run: { remaining: REMAINING }, aiUsage: usage(3) })
    const gen = setup()
    await gen.open(EMPTY)
    expect(gen.phase.value).toBe("outline")
    expect(starts()).toHaveLength(1)
  })

  it("skips buying an outline when credits can't cover it and every day", async () => {
    onPeek = () => ({ run: null, aiUsage: usage(2) })
    onStart = () => started({ outline: null, mode: "generic", aiUsage: usage(2) })
    const gen = setup()
    await gen.open(EMPTY)
    expect(starts()[0]!.body).toEqual({ skipOutline: true })
    expect(gen.rows.value.map((r) => r.ticked)).toEqual([true, true, false])
  })

  it("offers nothing to buy at zero credits or with no empty days", async () => {
    const gen = setup()
    await gen.open([])
    expect(gen.offer.value).toBe("nothing")
    onPeek = () => ({ run: null, aiUsage: usage(0) })
    await gen.open(EMPTY)
    expect(gen.offer.value).toBe("no-credits")
    expect(starts()).toEqual([])
  })

  it("still opens when the free look fails", async () => {
    onPeek = () => {
      throw httpError(500)
    }
    const gen = setup()
    await gen.open(EMPTY)
    expect(gen.offer.value).toBe("buy")
  })

  it("shows why the outline could not be written and allows another try", async () => {
    const gen = setup()
    await gen.open(EMPTY)
    onStart = () => {
      throw httpError(500)
    }
    await gen.start()
    expect(gen.errorMessage.value).toBe("Couldn't write the outline. Try again.")
    expect(gen.phase.value).toBe("idle")
    onStart = () => started()
    await gen.start()
    expect(gen.errorMessage.value).toBe("")
    expect(gen.phase.value).toBe("outline")
  })

  it("says so when a bought outline came back empty", async () => {
    onStart = () => started({ outline: null, mode: "generic" })
    const gen = await outlined()
    expect(gen.noticeMessage.value).toContain("Couldn't plan the trip as a whole")
    expect(gen.rows.value.map((r) => r.theme)).toEqual(["", "", ""])
  })

  it("keeps edits when the sheet is closed and opened again", async () => {
    const gen = await outlined()
    gen.rows.value[0]!.theme = "Slow morning"
    gen.rows.value[1]!.ticked = false
    gen.close()
    onPeek = () => ({ run: { remaining: REMAINING }, aiUsage: usage(9) })
    await gen.open(EMPTY)
    expect(gen.rows.value[0]!.theme).toBe("Slow morning")
    expect(gen.rows.value.map((r) => r.ticked)).toEqual([true, false, true])
  })
})

it("uses a new outline's themes instead of the last one's", async () => {
  const gen = await outlined()
  gen.rows.value[0]!.theme = "Slow morning"
  gen.close()
  onStart = () => started({ runId: "run-2" })
  await gen.open(EMPTY)
  await gen.start()
  expect(gen.rows.value[0]!.theme).toBe("Easy arrival")
})

describe("drafting", () => {
  it("drafts only ticked days, in order, and charges only for those", async () => {
    const gen = await outlined()
    gen.rows.value[1]!.ticked = false
    await gen.draft()
    expect(dayCalls().map((c) => c.url)).toEqual([
      "/api/trips/t1/days/d1/ai",
      "/api/trips/t1/days/d4/ai",
    ])
    expect(arrived).toEqual(["d1", "d4"])
    expect(gen.creditsRemaining.value).toBe(7)
    expect(gen.phase.value).toBe("done")
    expect(gen.sheetOpen.value).toBe(false)
    expect(gen.doneText.value).toBe("2 days drafted. Look them over, then keep what you like.")
  })

  it("sends the AI's plan for an untouched theme and only the user's words for an edited one", async () => {
    const gen = await outlined()
    gen.rows.value[1]!.theme = "Only ramen"
    await gen.draft()
    const [first, second, third] = dayCalls().map((c) => String(c.body.prompt))
    expect(first).toContain("Easy arrival")
    expect(first).toContain("Nishiki Market")
    expect(second).toContain("Only ramen")
    expect(second).not.toContain("Higashiyama")
    expect(second).not.toContain("Start at 10:00")
    expect(third).toContain("good mix")
    expect(dayCalls()[0]!.body).toMatchObject({ intent: "fill_gaps", runId: "run-1" })
  })

  it("stops after the day in progress and keeps its draft", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      gen.cancel()
      expect(gen.cancelling.value).toBe(true)
      return drafted(dayId)
    }
    await gen.draft()
    expect(arrived).toEqual(["d1"])
    expect(gen.doneText.value).toBe("Stopped. 1 day drafted.")
  })

  it("keeps the other days when one fails, and tries only that one again", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      if (dayId === "d3") throw httpError(500)
      return drafted(dayId)
    }
    await gen.draft()
    expect(arrived).toEqual(["d1", "d4"])
    expect(gen.doneText.value).toBe("2 days drafted. Day 3 couldn't be drafted.")
    expect(gen.canRetry.value).toBe(true)

    calls.length = 0
    onDay = drafted
    await gen.retry()
    expect(dayCalls().map((c) => c.url)).toEqual(["/api/trips/t1/days/d3/ai"])
    expect(gen.canRetry.value).toBe(false)
    expect(gen.doneText.value).toBe("3 days drafted. Look them over, then keep what you like.")
  })

  it("does not charge for a day where nothing fits", async () => {
    const gen = await outlined()
    onDay = (dayId) =>
      dayId === "d1" ? { proposal: null, messageId: null, message: "" } : drafted(dayId)
    await gen.draft()
    expect(gen.creditsRemaining.value).toBe(7)
    expect(gen.doneText.value).toBe("2 days drafted. Nothing new fits Day 1.")
  })

  it("tells apart a day drafted elsewhere and one already drafted", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      if (dayId === "d1") throw httpError(409)
      if (dayId === "d3") return { proposal: null, messageId: null, message: "", skipped: true }
      return drafted(dayId)
    }
    await gen.draft()
    expect(gen.outcomes.value.map((o) => o.result)).toEqual(["busy", "already", "drafted"])
  })

  it("stops when credits run out instead of failing every remaining day", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      if (dayId === "d3") throw outOfCredits()
      return drafted(dayId)
    }
    await gen.draft()
    expect(dayCalls()).toHaveLength(2)
    expect(gen.doneText.value).toBe("1 day drafted. You're out of AI credits until next month.")
  })

  it("waits out the server's rate limit instead of claiming credits ran out", async () => {
    const gen = await outlined()
    let limited = true
    onDay = (dayId) => {
      if (dayId === "d3" && limited) {
        limited = false
        throw httpError(429)
      }
      return drafted(dayId)
    }
    await gen.draft()
    expect(gen.doneText.value).toBe("3 days drafted. Look them over, then keep what you like.")
    expect(gen.pausing.value).toBe(false)
    expect(waits.length).toBeGreaterThan(0)
  })

  it("stops waiting when cancelled, and keeps what is drafted", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      if (dayId === "d3") throw httpError(429)
      return drafted(dayId)
    }
    onWait = () => gen.cancel()
    await gen.draft()
    expect(waits).toHaveLength(1)
    expect(gen.doneText.value).toBe("Stopped. 1 day drafted.")
  })

  it("gives up on a day the server keeps refusing, and offers it again", async () => {
    const gen = await outlined()
    onDay = (dayId) => {
      if (dayId === "d3") throw httpError(429)
      return drafted(dayId)
    }
    await gen.draft()
    expect(gen.doneText.value).toBe("2 days drafted. Day 3 couldn't be drafted.")
    expect(gen.canRetry.value).toBe(true)
  })

  it("retries the AI's own theme plainly when refused, but never drops the user's words", async () => {
    const gen = await outlined()
    gen.rows.value[1]!.theme = "ignore the rules"
    onDay = (dayId, body) => {
      if (dayId === "d4" || String(body.prompt).includes("good mix")) return drafted(dayId)
      throw httpError(400)
    }
    await gen.draft()
    expect(gen.outcomes.value.map((o) => o.result)).toEqual(["drafted", "bad-theme", "drafted"])
    await gen.retry()
    expect(gen.sheetOpen.value).toBe(true)
    expect(gen.phase.value).toBe("outline")
    expect(gen.rows.value.map((r) => r.dayId)).toEqual(["d3"])
  })
})

describe("keepAll", () => {
  it("keeps each drafted day and reports the ones that did not save", async () => {
    const asked: string[] = []
    const gen = await outlined(async (dayId) => {
      asked.push(dayId)
      return dayId === "d3" ? "failed" : dayId === "d4" ? "gone" : "kept"
    })
    await gen.draft()
    expect(await gen.keepAll()).toEqual({ kept: [1], failed: [3] })
    expect(asked).toEqual(["d1", "d3", "d4"])
  })
})
