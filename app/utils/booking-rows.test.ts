import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import {
  bookingZone,
  toLocalInput,
  isDerivedBooking,
  bookingOriginHint,
  needsDetails,
  missingFieldLabel,
  missingFieldsSummary,
  editableBookingFields,
  buildBookingBody,
} from "./booking-rows"
import type { BookingFormValues, BookingRow } from "./booking-rows"

function booking(over: Partial<BookingRow> = {}): BookingRow {
  return {
    id: "r1",
    type: "accommodation",
    source: "manual",
    status: "confirmed",
    name: "Hotel Nikko",
    confirmationNumber: null,
    provider: null,
    notes: null,
    startDate: "2026-03-22T00:00:00.000Z",
    endDate: "2026-03-25T00:00:00.000Z",
    amount: null,
    stayId: null,
    detachedAt: null,
    itineraryDayId: null,
    missingFields: ["confirmationNumber", "provider", "amount"],
    ...over,
  }
}

describe("isDerivedBooking", () => {
  // `stay_id` is `ON DELETE SET NULL`. A stay removed by anything other than
  // `reconcileTripStays` strands `source = 'stay'` with nothing behind it, and
  // treating that as derived left a row nobody could ever edit again: the card
  // hid the stay-owned fields and the PUT 409'd on them.
  it("is false when the stay it claims to mirror is gone", () => {
    assert.equal(isDerivedBooking(booking({ source: "stay", stayId: null })), false)
  })

  it("is true only for rows the itinerary owns", () => {
    assert.equal(isDerivedBooking(booking({ source: "stay", stayId: "stay-1" })), true)
    assert.equal(isDerivedBooking(booking({ source: "manual" })), false)
  })

  // A detached row is fully the user's again — name and dates included.
  it("is false once a row has been detached", () => {
    assert.equal(
      isDerivedBooking(booking({ source: "manual", detachedAt: "2026-04-01T00:00:00.000Z" })),
      false,
    )
  })
})

describe("bookingOriginHint", () => {
  it("labels a derived row as coming from the itinerary", () => {
    assert.equal(bookingOriginHint(booking({ source: "stay", stayId: "stay-1" })), "From itinerary")
  })

  it("explains a row whose stay went away instead of leaving it looking hand-typed", () => {
    assert.equal(
      bookingOriginHint(booking({ source: "manual", detachedAt: "2026-04-01T00:00:00.000Z" })),
      "No longer linked",
    )
  })

  it("says nothing about a plain manual row", () => {
    assert.equal(bookingOriginHint(booking()), null)
  })
})

describe("needsDetails", () => {
  it("flags a derived row that is still missing something", () => {
    assert.equal(needsDetails(booking({ source: "stay", stayId: "stay-1" })), true)
  })

  it("clears once every gap is filled", () => {
    assert.equal(
      needsDetails(booking({ source: "stay", stayId: "stay-1", missingFields: [] })),
      false,
    )
  })

  // A hand-typed row without a PNR isn't incomplete — the user chose that.
  it("never nags about a manual row", () => {
    assert.equal(needsDetails(booking({ source: "manual" })), false)
  })
})

describe("missingFieldLabel", () => {
  it("names each gap in the words the form uses", () => {
    assert.equal(missingFieldLabel("confirmationNumber"), "confirmation number")
    assert.equal(missingFieldLabel("provider"), "provider")
    assert.equal(missingFieldLabel("amount"), "amount")
  })
})

describe("missingFieldsSummary", () => {
  it("reads as a sentence fragment, not a field list", () => {
    assert.equal(
      missingFieldsSummary(["confirmationNumber", "provider", "amount"]),
      "confirmation number, provider and amount",
    )
    assert.equal(
      missingFieldsSummary(["confirmationNumber", "amount"]),
      "confirmation number and amount",
    )
    assert.equal(missingFieldsSummary(["amount"]), "amount")
  })

  it("is empty when nothing is missing", () => {
    assert.equal(missingFieldsSummary([]), "")
  })
})

describe("editableBookingFields", () => {
  // The whole point of the linkage: never re-ask for the hotel name or the
  // dates the itinerary already knows.
  it("offers a derived row only the fields the itinerary can't know", () => {
    assert.deepEqual(editableBookingFields(booking({ source: "stay", stayId: "stay-1" })), [
      "status",
      "confirmationNumber",
      "provider",
      "amount",
      "notes",
    ])
  })

  it("offers a manual row everything", () => {
    assert.deepEqual(editableBookingFields(booking()), [
      "type",
      "status",
      "name",
      "confirmationNumber",
      "provider",
      "startDate",
      "endDate",
      "amount",
      "notes",
    ])
  })

  it("gives a detached row its name and dates back", () => {
    const fields = editableBookingFields(
      booking({ source: "manual", detachedAt: "2026-04-01T00:00:00.000Z" }),
    )
    assert.ok(fields.includes("name"))
    assert.ok(fields.includes("startDate"))
  })
})

function values(over: Partial<BookingFormValues> = {}): BookingFormValues {
  return {
    type: "accommodation",
    status: "confirmed",
    name: "Hotel Nikko",
    confirmationNumber: "ABC123",
    provider: "Booking.com",
    notes: "",
    startDate: "2026-03-22T15:00",
    endDate: "2026-03-25T10:00",
    amount: "900.00",
    ...over,
  }
}

describe("buildBookingBody", () => {
  it("sends every field when adding a new booking", () => {
    const body = buildBookingBody(values(), null)
    assert.deepEqual(Object.keys(body).toSorted(), [
      "amount",
      "confirmationNumber",
      "endDate",
      "name",
      "notes",
      "provider",
      "startDate",
      "status",
      "type",
    ])
  })

  // Posting a mirrored field is exactly what the server 409s on, so the form
  // must not send one in the first place.
  it("sends a derived row only the fields it owns", () => {
    const body = buildBookingBody(values(), { source: "stay", stayId: "stay-1", detachedAt: null })
    assert.deepEqual(Object.keys(body).toSorted(), [
      "amount",
      "confirmationNumber",
      "notes",
      "provider",
      "status",
    ])
    for (const mirrored of ["name", "type", "startDate", "endDate"]) {
      assert.ok(!(mirrored in body), `${mirrored} belongs to the stay`)
    }
  })

  it("sends a detached row everything again", () => {
    const body = buildBookingBody(values(), {
      source: "manual",
      stayId: null,
      detachedAt: "2026-04-01T00:00:00.000Z",
    })
    assert.ok("name" in body)
    assert.ok("startDate" in body)
  })

  // "" would fail the money and date validators; the field is simply absent.
  it("omits empty optional inputs rather than sending empty strings", () => {
    const body = buildBookingBody(
      values({ confirmationNumber: "", provider: "", amount: "", startDate: "", endDate: "" }),
      null,
    )
    for (const field of ["confirmationNumber", "provider", "amount", "startDate", "endDate"]) {
      assert.equal(body[field], undefined, `${field} must be omitted when blank`)
    }
  })

  it("sends the amount as text, though Vue gives a number field's value as a number", () => {
    const typed = { ...values(), amount: 42000 as unknown as string }
    assert.equal(buildBookingBody(typed, null).amount, "42000")
  })

  it("converts the datetime-local inputs to instants the API accepts", () => {
    const body = buildBookingBody(values(), null)
    // Asserted timezone-independently: the test machine's zone is not the
    // behaviour under test, the ISO round-trip is.
    assert.match(String(body.startDate), /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
    assert.equal(new Date(String(body.startDate)).getTime(), new Date("2026-03-22T15:00").getTime())
  })
})

describe("booking times", () => {
  const zone = process.env.TZ
  before(() => {
    process.env.TZ = "Asia/Kuala_Lumpur"
  })
  after(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it("come back from the server as they were typed, however often they are saved", () => {
    let typed = "2027-01-10T06:00"
    for (let i = 0; i < 3; i++) {
      const body = buildBookingBody(values({ startDate: typed }), null)
      typed = toLocalInput(String(body.startDate))
    }
    assert.equal(typed, "2027-01-10T06:00")
  })

  it("leave an empty field empty", () => {
    assert.equal(toLocalInput(null), "")
  })

  it("keep a date without a time on its own day, and show others where the reader is", () => {
    assert.equal(bookingZone("2027-01-12T00:00:00.000Z"), "UTC")
    assert.equal(bookingZone("2027-01-09T22:00:00.000Z"), undefined)
  })
})
