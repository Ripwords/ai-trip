import { beforeEach, describe, expect, it } from "bun:test"
import { nextTick, ref } from "vue"
import type { ReviewFinding } from "~/types/review"
import { useTripReview } from "./useTripReview"

const f = (id: string): ReviewFinding => ({
  id,
  code: id,
  severity: "warning",
  title: id,
  message: id,
  recommendation: "",
  dayId: "d1",
  dayNumber: 1,
})
const review = (ids: string[], ran?: boolean) => ({
  findings: { critical: [], warning: ids.map(f), suggestion: [] },
  ...(ran === undefined ? {} : { judgment: { ran } }),
})

const calls: { judgment: boolean }[] = []
let answer: (judgment: boolean) => unknown
beforeEach(() => {
  calls.length = 0
  answer = () => review(["a"])
  Object.assign(globalThis, {
    $fetch: async (_url: string, o: { body: { judgment: boolean } }) => {
      calls.push({ judgment: o.body.judgment })
      return answer(o.body.judgment)
    },
  })
})

const settle = async () => {
  await nextTick()
  await new Promise((r) => setTimeout(r, 5))
}
const setup = () => {
  const plan = ref("v1")
  return { plan, review: useTripReview("t1", () => plan.value, { delayMs: 0 }) }
}

describe("useTripReview", () => {
  it("checks again after the plan changes, once for a burst of changes", async () => {
    const { plan, review: r } = setup()
    await r.check()
    expect(r.findings.value.map((x) => x.id)).toEqual(["a"])
    plan.value = "v2"
    plan.value = "v3"
    await settle()
    expect(calls).toEqual([{ judgment: false }, { judgment: false }])
  })

  it("keeps the newest answer when an older one arrives late", async () => {
    const { review: r } = setup()
    let release = () => {}
    answer = () => new Promise((done) => (release = () => done(review(["old"]))))
    const slow = r.check()
    answer = () => review(["new"])
    await r.check()
    release()
    await slow
    expect(r.findings.value.map((x) => x.id)).toEqual(["new"])
    expect(r.checking.value).toBe(false)
  })

  it("keeps the last findings and says so when a check fails", async () => {
    const { review: r } = setup()
    await r.check()
    answer = () => Promise.reject(new Error("offline"))
    await r.check()
    expect(r.findings.value).toHaveLength(1)
    expect(r.checkFailed.value).toBe(true)
  })

  it("lists only what the deeper look adds, and never asks for it by itself", async () => {
    const { plan, review: r } = setup()
    await r.check()
    answer = (judgment) => (judgment ? review(["a", "pace"], true) : review(["a"]))
    await r.askDeeper()
    expect(r.deeper.value?.map((x) => x.id)).toEqual(["pace"])
    expect(r.deeperIsOld.value).toBe(false)
    plan.value = "v2"
    await settle()
    expect(r.deeperIsOld.value).toBe(true)
    expect(calls.filter((c) => c.judgment)).toHaveLength(1)
  })

  it("explains a deeper look that didn't run, and spent credits", async () => {
    const { review: r } = setup()
    answer = () => review([], false)
    await r.askDeeper()
    expect(r.deeper.value).toBeNull()
    expect(r.deeperError.value).toBe("That didn't work, and no credit was used. Try again.")
    answer = () => Promise.reject({ statusCode: 429, data: { data: { code: "out-of-credits" } } })
    await r.askDeeper()
    expect(r.deeperError.value).toBe("You're out of AI credits until next month.")
  })
})
