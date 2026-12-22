export interface NewTripForm {
  countryCode: string | null
  startDate: string
  endDate: string
  /** A number input hands back a number once it parses, and "" when empty. */
  partySize: string | number
}

export interface NewTripProblem {
  field: "country" | "startDate" | "endDate" | "partySize"
  message: string
}

/** The bounds the server enforces, from server/lib/party-size.ts. */
export const PARTY_SIZE_MIN = 1
export const PARTY_SIZE_MAX = 50

/** The traveller count, null when left blank, undefined when it can't be used. */
export function parsePartySize(value: string | number): number | null | undefined {
  const raw = String(value).trim()
  if (!raw) return null
  const count = Number(raw)
  return Number.isInteger(count) && count >= PARTY_SIZE_MIN && count <= PARTY_SIZE_MAX
    ? count
    : undefined
}

/** The first thing standing between this form and a trip, in the order it is read. */
export function firstMissing(form: NewTripForm): NewTripProblem | null {
  if (!form.countryCode) return { field: "country", message: "Pick a country to continue." }
  if (!form.startDate) return { field: "startDate", message: "Pick a start date." }
  if (!form.endDate) return { field: "endDate", message: "Pick an end date." }
  if (form.endDate < form.startDate) {
    return { field: "endDate", message: "The end date is before the start date." }
  }
  if (parsePartySize(form.partySize) === undefined) {
    return {
      field: "partySize",
      message: `Enter a whole number from ${PARTY_SIZE_MIN} to ${PARTY_SIZE_MAX}, or leave it blank.`,
    }
  }
  return null
}
