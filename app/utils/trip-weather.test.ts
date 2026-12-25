import assert from "node:assert/strict"
import { it } from "node:test"
import { weatherLocations, weatherText } from "./trip-weather"

const sydney = { lat: -33.87, lng: 151.21 }
const melbourne = { lat: -37.81, lng: 144.96 }
function day(n: number, stop?: typeof sydney, stay?: typeof sydney) {
  return {
    date: `2027-01-0${n}`,
    dayNumber: n,
    activities: stop ? [stop] : [],
    accommodationName: stay ? "Hotel" : null,
    accommodationLat: stay?.lat ?? null,
    accommodationLng: stay?.lng ?? null,
  }
}

it("uses each day's mapped stop first, carries the stay and groups nearby days including returns", () => {
  assert.deepEqual(
    weatherLocations([
      day(1, melbourne, sydney),
      day(2),
      day(3, { ...sydney, lat: -33.88 }),
      day(4, melbourne),
      day(5),
    ]),
    [
      { ...melbourne, dates: ["2027-01-01", "2027-01-04"] },
      { ...sydney, dates: ["2027-01-02", "2027-01-03", "2027-01-05"] },
    ],
  )
})

it("fills gaps from the closest located day in either direction and skips an unmapped trip", () => {
  assert.deepEqual(
    weatherLocations([day(1), day(2, sydney), day(3), day(4), day(5, melbourne), day(6)]),
    [
      { ...sydney, dates: ["2027-01-01", "2027-01-02", "2027-01-03"] },
      { ...melbourne, dates: ["2027-01-04", "2027-01-05", "2027-01-06"] },
    ],
  )
  assert.deepEqual(weatherLocations([day(1)]), [])
})

it("caps distinct locations without assigning a distant city's weather", () => {
  const groups = weatherLocations(
    Array.from({ length: 8 }, (_, i) => day(i + 1, { lat: i, lng: 0 })),
  )
  assert.equal(groups.length, 6)
  assert.equal(groups.flatMap((group) => group.dates).length, 6)
})

it("labels every day in words and separates rain frequency from forecast probability", () => {
  const temps = { date: "2027-01-01", tempMin: 18, tempMax: 24 }
  assert.equal(
    weatherText({ ...temps, kind: "typical", wetFraction: 1 / 3 }),
    "Usually 18–24°, rain on 33% of days",
  )
  assert.equal(weatherText({ ...temps, kind: "actual", weatherCode: 3 }), "It was 18–24°, overcast")
  assert.equal(
    weatherText({ ...temps, kind: "forecast", weatherCode: null, rainChance: 0 }),
    "Forecast 18–24°, 0% chance of rain",
  )
  assert.equal(
    weatherText({ ...temps, kind: "forecast", weatherCode: null, rainChance: null }),
    "Forecast 18–24°",
  )
})
