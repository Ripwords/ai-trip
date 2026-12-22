import { countries } from "#shared/utils/countries"
import type { CountryInfo } from "#shared/utils/countries"

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** Countries for a typed search, with the one most likely meant at the top. */
export function matchCountries(
  query: string,
  from: readonly CountryInfo[] = countries,
): readonly CountryInfo[] {
  const q = plain(query.trim())
  if (!q) return from
  const rank = (country: CountryInfo) => {
    const name = plain(country.name)
    if (country.alpha2.toLowerCase() === q) return 0
    if (name.startsWith(q)) return 1
    if (name.includes(` ${q}`)) return 2
    return name.includes(q) ? 3 : 4
  }
  return from
    .map((country) => ({ country, rank: rank(country) }))
    .filter((match) => match.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .map((match) => match.country)
}
