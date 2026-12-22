import { describe, expect, it } from "bun:test"
import { parsePartySize } from "../../shared/utils/party-size"
import { firstMissing, type NewTripForm } from "./new-trip"

const ready: NewTripForm = {
  countryCode: "JP",
  startDate: "2027-01-10",
  endDate: "2027-01-14",
  partySize: "",
}

describe("firstMissing", () => {
  it("lets a trip with a country and dates through", () => {
    expect(firstMissing(ready)).toBeNull()
    expect(firstMissing({ ...ready, endDate: ready.startDate })).toBeNull()
  })

  it("asks for the destination before anything else", () => {
    expect(firstMissing({ countryCode: null, startDate: "", endDate: "", partySize: "x" })).toEqual(
      { field: "country", message: "Pick a country to continue." },
    )
  })

  it("asks for each empty date by name", () => {
    expect(firstMissing({ ...ready, startDate: "" })?.message).toBe("Pick a start date.")
    expect(firstMissing({ ...ready, endDate: "" })?.message).toBe("Pick an end date.")
  })

  it("points at the end date when it comes before the start", () => {
    expect(firstMissing({ ...ready, endDate: "2027-01-09" })).toEqual({
      field: "endDate",
      message: "The end date is before the start date.",
    })
  })

  it("checks the traveller count last, since it is optional", () => {
    expect(firstMissing({ ...ready, partySize: 0 })).toEqual({
      field: "partySize",
      message: "Enter a whole number from 1 to 50, or leave it blank.",
    })
  })
})

describe("parsePartySize", () => {
  it("reads a blank as not set", () => {
    expect(parsePartySize(" ")).toBeNull()
  })
  it("reads what a number input hands back", () => {
    expect(parsePartySize(4)).toBe(4)
    expect(parsePartySize("50")).toBe(50)
  })
  it("refuses fractions and counts out of range", () => {
    for (const bad of [0, 51, 2.5, "two"]) expect(parsePartySize(bad)).toBeUndefined()
  })
})
