export interface FlightInfo {
  flightNumber: string
  time: string | null
  /** The airport's IANA zone; null shows the viewer's zone. */
  timeZone: string | null
  airport: string | null
}

export interface DayFlight extends FlightInfo {
  kind: "arrival" | "departure"
  title: string
  icon: string
}

/** A day's flights in the order they happen. A same-day hop leaves before it lands. */
export function dayFlights(
  arrival: FlightInfo | null | undefined,
  departure: FlightInfo | null | undefined,
): DayFlight[] {
  const rows: DayFlight[] = []
  if (arrival) {
    rows.push({
      ...arrival,
      kind: "arrival",
      title: arrival.airport ? `Land at ${arrival.airport}` : "Landing",
      icon: "lucide:plane-landing",
    })
  }
  if (departure) {
    rows.push({
      ...departure,
      kind: "departure",
      title: departure.airport ? `Take off from ${departure.airport}` : "Taking off",
      icon: "lucide:plane-takeoff",
    })
  }
  const departsFirst =
    !!departure?.time && !!arrival?.time && Date.parse(departure.time) < Date.parse(arrival.time)
  return departsFirst ? rows.toReversed() : rows
}
