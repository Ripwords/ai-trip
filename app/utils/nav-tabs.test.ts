import { describe, expect, test } from "bun:test"
import { isTabActive, NAV_TABS } from "./nav-tabs"

const lit = (path: string) =>
  NAV_TABS.filter((tab) => isTabActive(tab.to, path)).map((tab) => tab.label)

describe("the tabs", () => {
  test("are Trips, Flights and Travels", () => {
    expect(NAV_TABS.map((tab) => tab.label)).toEqual(["Trips", "Flights", "Travels"])
  })

  test("Trips stays lit inside a trip", () => {
    expect(lit("/dashboard")).toEqual(["Trips"])
    expect(lit("/trips/abc")).toEqual(["Trips"])
    expect(lit("/trips/new")).toEqual(["Trips"])
  })

  test("a year recap belongs to Travels", () => {
    expect(lit("/recap/2026")).toEqual(["Travels"])
    expect(lit("/travels")).toEqual(["Travels"])
  })

  test("the rest light one tab or none", () => {
    expect(lit("/flights")).toEqual(["Flights"])
    expect(lit("/settings")).toEqual([])
    expect(lit("/flightsomething")).toEqual([])
  })
})
