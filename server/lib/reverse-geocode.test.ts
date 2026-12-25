import { afterEach, expect, test } from "bun:test"
import { reverseGeocode } from "./google-maps"

const original = Reflect.get(globalThis, "$fetch")
afterEach(() => Reflect.set(globalThis, "$fetch", original))

function answer(body: unknown) {
  const calls: { params: Record<string, string> }[] = []
  Reflect.set(globalThis, "$fetch", async (_url: string, options: (typeof calls)[number]) => {
    calls.push(options)
    return body
  })
  return calls
}

test("reads the country and region, in English", async () => {
  const calls = answer({
    status: "OK",
    results: [
      {
        address_components: [{ long_name: "8F8C+2X", short_name: "8F8C+2X", types: ["plus_code"] }],
      },
      {
        address_components: [
          { long_name: "Munich", short_name: "Munich", types: ["locality", "political"] },
          {
            long_name: "Bavaria",
            short_name: "BY",
            types: ["administrative_area_level_1", "political"],
          },
          { long_name: "Germany", short_name: "DE", types: ["country", "political"] },
        ],
      },
    ],
  })
  expect(await reverseGeocode(48.14, 11.58)).toEqual({
    countryCode: "DE",
    countryName: "Germany",
    region: { long: "Bavaria", short: "BY" },
  })
  expect(calls[0]?.params).toMatchObject({ latlng: "48.14,11.58", language: "en" })
})

test("open sea has no country", async () => {
  answer({ status: "ZERO_RESULTS", results: [] })
  expect(await reverseGeocode(0, -30)).toBeNull()
})

test("a failed lookup throws, so it is never cached as an answer", async () => {
  answer({ status: "OVER_QUERY_LIMIT", results: [] })
  await expect(reverseGeocode(1, 1)).rejects.toThrow("OVER_QUERY_LIMIT")
})

test("a network error does not carry the API key into the logs", async () => {
  Reflect.set(globalThis, "$fetch", async () => {
    throw new Error('[GET] "https://maps.googleapis.com/?key=secret": 500')
  })
  await expect(reverseGeocode(1, 1)).rejects.toThrow("no answer")
})
