import { countries } from "#shared/utils/countries"
import { matchRegion } from "./holidays"

/** The country and region a formatted address ends in. A hint, not a lookup. */
export interface AddressArea {
  countryCode: string
  /** The holiday data's region code, when the address names a region it knows. */
  regionCode: string | null
}

const COUNTRY_BY_NAME = new Map(countries.map((c) => [c.name.toLowerCase(), c.alpha2]))
/** How Google ends an address, where our own country list has another name. */
for (const [name, code] of [
  ["usa", "US"],
  ["uk", "GB"],
  ["türkiye", "TR"],
  ["czechia", "CZ"],
  ["macao", "MO"],
] as const) {
  COUNTRY_BY_NAME.set(name, code)
}

/** "80000 Johor Bahru" to "Johor Bahru", and "NY 10001" to "NY". */
const withoutPostcode = (part: string) =>
  part
    .trim()
    .split(/\s+/)
    .filter((word) => !/\d/.test(word))
    .join(" ")

export function addressArea(address: string | null | undefined): AddressArea | null {
  const parts = (address ?? "").split(/,| - /).map(withoutPostcode).filter(Boolean)
  const countryCode = COUNTRY_BY_NAME.get(parts.at(-1)?.toLowerCase() ?? "")
  if (!countryCode) return null
  // The region sits just before the country. The first part is the street or the venue.
  for (const part of parts.slice(1, -1).toReversed().slice(0, 2)) {
    // Australian addresses keep the state behind the town: "Sydney NSW".
    const names = [part, /[A-Z]{2,3}$/.exec(part)?.[0] ?? part]
    const regionCode = matchRegion(countryCode, { long: names[0]!, short: names[1]! })
    if (regionCode) return { countryCode, regionCode }
  }
  return { countryCode, regionCode: null }
}
