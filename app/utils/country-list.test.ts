import { describe, expect, test } from "bun:test"
import { countries } from "../../shared/utils/countries"
import { countryRows, type CountryVisit } from "./country-list"

const visits = new Map<string, CountryVisit>([
  ["TH", "want_to_visit"],
  ["QA", "layover"],
  ["VN", "visited"],
  ["JP", "visited"],
  ["AU", "want_to_visit"],
])
const visas = { JP: { visaStatus: "visa-free", maxStayDays: 90 } }
const names = (query: string) =>
  countryRows(countries, visits, visas, query).map((row) => row.country.name)

describe("the country list", () => {
  test("starts with visited, layovers, then want to go, each by name", () => {
    expect(names("").slice(0, 5)).toEqual(["Japan", "Vietnam", "Qatar", "Australia", "Thailand"])
  })

  test("lists every other country by name after them", () => {
    const rest = names("").slice(5)
    expect(rest).toHaveLength(countries.length - 5)
    expect(rest).toEqual(rest.toSorted((a, b) => a.localeCompare(b, "en")))
  })

  test("finds a country typed without its accents", () => {
    expect(names("cote")).toContain("Côte d'Ivoire")
    expect(names("SAO TOME")).toContain("São Tomé and Príncipe")
  })

  test("a search puts the country being typed first", () => {
    expect(names("ind")[0]).toBe("India")
  })

  test("no match gives an empty list", () => {
    expect(names("zzzz")).toEqual([])
  })

  test("each row carries its mark and its visa answer", () => {
    const [japan] = countryRows(countries, visits, visas, "japan")
    expect(japan).toMatchObject({ visitType: "visited", visa: { visaStatus: "visa-free" } })
    const [france] = countryRows(countries, visits, visas, "france")
    expect(france).toMatchObject({ visitType: null, visa: null })
  })
})
