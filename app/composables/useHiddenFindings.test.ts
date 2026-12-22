import { beforeEach, describe, expect, it } from "bun:test"
import { ref } from "vue"
import { useHiddenFindings } from "./useHiddenFindings"

const saved = new Map<string, string>()
let full = false
beforeEach(() => {
  saved.clear()
  full = false
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error("QuotaExceededError")
        saved.set(k, v)
      },
    },
  })
})

const day = (ids: string[]) => ({ id: "d1", activities: ids.map((id) => ({ id })) })
const finding = { code: "late-ending", dayId: "d1" }

describe("useHiddenFindings", () => {
  it("is still hidden after a reload, and back once the day changes", () => {
    const days = ref([day(["s1"])])
    const first = useHiddenFindings("t1", days)
    first.load()
    first.hide(finding, "s1")
    expect(first.hidden.value.size).toBe(1)

    const second = useHiddenFindings("t1", days)
    second.load()
    expect(second.hidden.value.size).toBe(1)
    days.value = [day(["s1", "s2"])]
    expect(second.hidden.value.size).toBe(0)
  })

  it("keeps trips apart, and works with unreadable or full storage", () => {
    const days = ref([day(["s1"])])
    saved.set("plantrip:hidden-findings:t2", "{oops")
    full = true
    const other = useHiddenFindings("t2", days)
    other.load()
    expect(other.hidden.value.size).toBe(0)
    other.hide(finding, "s1")
    expect(other.hidden.value.size).toBe(1)
  })
})
