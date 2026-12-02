import type { FlightLookupResult } from "./flight-api"

/** The fields of a user's stored flight that place it in their itinerary. */
export interface StoredFlight {
  flightNumber: string
  flightDate: string
  departureAirport: string | null
  arrivalAirport: string | null
  scheduledDepartureTime: Date | null
  scheduledArrivalTime: Date | null
}

/** The leg departing from `departureAirport`, else the first leg. */
export function pickLeg(
  legs: FlightLookupResult[],
  departureAirport: string | null,
): FlightLookupResult | null {
  return legs.find((leg) => leg.departureAirport === departureAirport) ?? legs[0] ?? null
}

/**
 * Whether `a` happens before `b`. Compares instants when both are known, and
 * falls back to the flight dates when either is missing.
 */
function before(
  a: { time: Date | null; date: string },
  b: { time: Date | null; date: string },
): boolean {
  if (a.time && b.time) return a.time.getTime() <= b.time.getTime()
  return a.date < b.date
}

function sortKey(time: Date | null, date: string): number {
  return time?.getTime() ?? Date.parse(date)
}

/**
 * Guess which leg of a multi-leg flight number the user is on from the flights
 * around it: the leg that departs from where their previous flight landed, else
 * the leg that lands where their next flight departs. Null when neither lines
 * up, or when there is only one leg to choose from.
 *
 * "Previous" means landing before the last leg departs, not the first, so a
 * connection onto the second leg counts even when it lands after the first leg
 * has left.
 */
export function inferDepartureAirport(
  legs: FlightLookupResult[],
  otherFlights: StoredFlight[],
  flight: { flightNumber: string; flightDate: string },
): string | null {
  if (legs.length < 2) return null
  const date = flight.flightDate
  const others = otherFlights.filter(
    (f) => !(f.flightNumber === flight.flightNumber && f.flightDate === date),
  )

  const lastDeparture = { time: legs.at(-1)!.scheduledDepartureTime, date }
  const previous = others
    .filter((f) => before({ time: f.scheduledArrivalTime, date: f.flightDate }, lastDeparture))
    .toSorted(
      (a, b) =>
        sortKey(b.scheduledArrivalTime, b.flightDate) -
        sortKey(a.scheduledArrivalTime, a.flightDate),
    )[0]
  const continuing = legs.find(
    (leg) => leg.departureAirport !== null && leg.departureAirport === previous?.arrivalAirport,
  )
  if (continuing) return continuing.departureAirport

  const firstArrival = { time: legs[0]!.scheduledArrivalTime, date }
  const next = others
    .filter((f) => before(firstArrival, { time: f.scheduledDepartureTime, date: f.flightDate }))
    .toSorted(
      (a, b) =>
        sortKey(a.scheduledDepartureTime, a.flightDate) -
        sortKey(b.scheduledDepartureTime, b.flightDate),
    )[0]
  const feeding = legs.find(
    (leg) => leg.arrivalAirport !== null && leg.arrivalAirport === next?.departureAirport,
  )
  return feeding?.departureAirport ?? null
}
