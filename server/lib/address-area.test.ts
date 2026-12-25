import { expect, test } from "bun:test"
import { addressArea } from "./address-area"

const CASES: [address: string | null, expected: string | null][] = [
  ["900 South Woodlands Dr, Singapore 730900", "SG:"],
  ["106, Jalan Wong Ah Fook, 80000 Johor Bahru, Johor Darul Ta'zim, Malaysia", "MY:01"],
  ["Jalan Ampang, 50450 Kuala Lumpur, Malaysia", "MY:14"],
  ["20 W 34th St., New York, NY 10001, USA", "US:NY"],
  ["Bennelong Point, Sydney NSW 2000, Australia", "AU:NSW"],
  ["Marienplatz 1, 80331 München, Germany", "DE:"],
  ["Westminster, London SW1A 0AA, UK", "GB:"],
  ["1 Sheikh Mohammed bin Rashid Blvd - Downtown Dubai - Dubai - United Arab Emirates", "AE:"],
  ["Orchard Road", null],
  ["", null],
  [null, null],
]

test("reads the country and region at the end of an address", () => {
  for (const [address, expected] of CASES) {
    const area = addressArea(address)
    expect([address, area && `${area.countryCode}:${area.regionCode ?? ""}`]).toEqual([
      address,
      expected,
    ])
  }
})
