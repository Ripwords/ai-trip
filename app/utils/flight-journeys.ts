import { departureInstant, type OrderableFlight } from "#shared/utils/flight-order"

export interface JourneyFlight extends OrderableFlight {
  departureAirport: string | null
  arrivalAirport: string | null
  /** Local calendar dates at each end, from the flight API. Null on unenriched rows. */
  departureDate?: string | null
  arrivalDate?: string | null
}

export interface Journey<T extends JourneyFlight> {
  /** Chronological legs; consecutive legs connect at the same airport. */
  legs: [T, ...T[]]
}

function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000
}

/**
 * Does `outbound` continue the trip `inbound` was on? Same airport, filed no more
 * than a day apart. The layover card uses this rule too.
 */
export function isConnection(inbound: JourneyFlight, outbound: JourneyFlight): boolean {
  return (
    !!inbound.arrivalAirport &&
    inbound.arrivalAirport === outbound.departureAirport &&
    daysApart(inbound.flightDate, outbound.flightDate) <= 1
  )
}

/** Groups flights, in any order, into door-to-door journeys joined by connections. */
export function flightJourneys<T extends JourneyFlight>(flights: readonly T[]): Journey<T>[] {
  const chronological = flights.toSorted((a, b) => departureInstant(a) - departureInstant(b))
  const journeys: Journey<T>[] = []
  for (const flight of chronological) {
    const current = journeys.at(-1)
    if (current && isConnection(current.legs.at(-1)!, flight)) current.legs.push(flight)
    else journeys.push({ legs: [flight] })
  }
  return journeys
}

const departureDay = (f: JourneyFlight) => f.departureDate ?? f.flightDate
const arrivalDay = (f: JourneyFlight) => f.arrivalDate ?? f.flightDate

/**
 * The flight a traveler lands on and the one they leave on, for one calendar day.
 * Only a journey's last leg counts as an arrival: landing for a connection is not
 * arriving anywhere. When several journeys end that day, the last one is where
 * they sleep; when several start, the first is when they leave. The flight home
 * (the last journey, landing where the first one left) lands nowhere they stay.
 */
export function flightsOnDay<T extends JourneyFlight>(
  journeys: readonly Journey<T>[],
  date: string,
): { arrival: T | null; departure: T | null } {
  const home = journeys.length > 1 ? journeys[0]!.legs[0].departureAirport : null
  const homeward = journeys.at(-1)
  const returnsHome = (j: Journey<T>) =>
    j === homeward && !!home && j.legs.at(-1)!.arrivalAirport === home
  const arrival = journeys.findLast((j) => arrivalDay(j.legs.at(-1)!) === date && !returnsHome(j))
  const departure = journeys.find((j) => departureDay(j.legs[0]) === date)
  return { arrival: arrival?.legs.at(-1) ?? null, departure: departure?.legs[0] ?? null }
}
