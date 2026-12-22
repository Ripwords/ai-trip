import { describe, expect, it } from "bun:test"
import { matchCountries } from "./match-countries"

const first = (query: string) => matchCountries(query)[0]?.name

describe("matchCountries", () => {
  it("puts the country being typed first", () => {
    expect(first("jap")).toBe("Japan")
    expect(first("ind")).toBe("India")
    expect(first(" ind ")).toBe("India")
  })
  it("reads two letters that are a country code as that country", () => {
    expect(matchCountries("jp")[0]?.alpha2).toBe("JP")
    expect(matchCountries("us")[0]?.alpha2).toBe("US")
  })
  it("still finds a word inside a name", () => {
    expect(matchCountries("korea").some((c) => c.alpha2 === "KR")).toBe(true)
  })
  it("lists everything for an empty search and nothing for nonsense", () => {
    expect(matchCountries("").length).toBeGreaterThan(150)
    expect(matchCountries("zzzz")).toEqual([])
  })
})
