import { countries } from "../../shared/utils/countries"

/** Countries for a typed search, with the one most likely meant at the top. */
export function matchCountries(query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return countries
  const rank = (country: (typeof countries)[number]) => {
    const name = country.name.toLowerCase()
    if (country.alpha2.toLowerCase() === q) return 0
    if (name.startsWith(q)) return 1
    if (name.includes(` ${q}`)) return 2
    return name.includes(q) ? 3 : 4
  }
  return countries
    .map((country) => ({ country, rank: rank(country) }))
    .filter((match) => match.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .map((match) => match.country)
}
