import { describe, expect, test } from "bun:test"
import { rulesFor, visaShort } from "./visa-answer"

describe("the short visa answer in a list row", () => {
  test("says the rule and how long you may stay", () => {
    expect(visaShort({ visaStatus: "visa-free", maxStayDays: 90 })).toBe("Visa-free, 90 days")
    expect(visaShort({ visaStatus: "visa-on-arrival", maxStayDays: 1 })).toBe(
      "Visa on arrival, 1 day",
    )
    expect(visaShort({ visaStatus: "evisa", maxStayDays: null })).toBe("eVisa needed")
    expect(visaShort({ visaStatus: "visa-required", maxStayDays: null })).toBe("Visa needed")
  })

  test("says nothing when the rule is not known", () => {
    expect(visaShort(null)).toBeNull()
    expect(visaShort({ visaStatus: "something-new", maxStayDays: 5 })).toBeNull()
  })
})

describe("the rules shown for a passport", () => {
  const loaded = { passport: "MY", rules: { JP: { visaStatus: "visa-free", maxStayDays: 90 } } }

  test("are the ones loaded for that passport", () => {
    expect(rulesFor(loaded, "MY")).toEqual(loaded.rules)
  })

  test("are empty while another passport's rules are still loading", () => {
    expect(rulesFor(loaded, "GB")).toEqual({})
    expect(rulesFor(loaded, null)).toEqual({})
    expect(rulesFor(null, "MY")).toEqual({})
  })
})
