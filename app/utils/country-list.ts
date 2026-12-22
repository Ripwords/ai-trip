import type { CountryInfo } from "../../shared/utils/countries"
import { matchCountries } from "./match-countries"
import type { VisaRule } from "./visa-answer"

export type CountryVisit = "visited" | "layover" | "want_to_visit"

export interface CountryRow {
  country: CountryInfo
  visitType: CountryVisit | null
  visa: VisaRule | null
}

const GROUP: Readonly<Record<CountryVisit, number>> = { visited: 0, layover: 1, want_to_visit: 2 }
const LAST = 3

/** The countries for the list: yours first, or the best match first when searching. */
export function countryRows(
  countries: readonly CountryInfo[],
  visits: ReadonlyMap<string, CountryVisit>,
  visas: Readonly<Record<string, VisaRule>>,
  query: string,
): CountryRow[] {
  const rows = matchCountries(query, countries).map((country) => ({
    country,
    visitType: visits.get(country.alpha2) ?? null,
    visa: visas[country.alpha2] ?? null,
  }))
  if (query.trim()) return rows
  const group = (row: CountryRow) => (row.visitType ? GROUP[row.visitType] : LAST)
  return rows.toSorted(
    (a, b) => group(a) - group(b) || a.country.name.localeCompare(b.country.name, "en"),
  )
}
