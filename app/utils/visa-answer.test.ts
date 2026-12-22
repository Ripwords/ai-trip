import { describe, expect, test } from "bun:test"
import { rulesFor, visaAnswer, visaShort } from "./visa-answer"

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

describe("the visa answer in the country panel", () => {
  const ask = (visaStatus: string, maxStayDays: number | null = null) =>
    visaAnswer({ passport: "MY", destination: "JP", status: { visaStatus, maxStayDays } })

  test("says when no visa is needed, and for how long", () => {
    expect(ask("visa-free", 90)).toEqual({
      text: "No visa needed for up to 90 days.",
      tone: "good",
      action: "details",
    })
    expect(ask("visa-free").text).toBe("No visa needed.")
    expect(ask("visa-free", 1).text).toBe("No visa needed for up to 1 day.")
  })

  test("says what to do when a visa is needed", () => {
    expect(ask("visa-on-arrival", 30)).toEqual({
      text: "You can get a visa when you arrive, for up to 30 days.",
      tone: "info",
      action: "details",
    })
    expect(ask("evisa")).toEqual({
      text: "You need an eVisa before you travel.",
      tone: "warn",
      action: "details",
    })
    expect(ask("visa-required", 30).text).toBe(
      "You need a visa before you travel, for up to 30 days.",
    )
  })

  test("admits when the answer isn't known", () => {
    const unknown = {
      text: "We don't have an answer for this passport yet.",
      tone: "info",
      action: "details",
    } as const
    expect(visaAnswer({ passport: "MY", destination: "JP" })).toEqual(unknown)
    expect(ask("something-new")).toEqual(unknown)
  })

  test("your own country needs nothing", () => {
    expect(visaAnswer({ passport: "MY", destination: "MY" })).toEqual({
      text: "This is your passport country, so you don't need a visa.",
      tone: "good",
      action: null,
    })
  })

  test("asks for a passport when none is saved", () => {
    expect(visaAnswer({ passport: null, destination: "JP" })).toEqual({
      text: "Add your passport to see visa rules.",
      tone: "info",
      action: "add-passport",
    })
  })
})
