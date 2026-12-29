import { createHash, randomBytes } from "node:crypto"

/**
 * The calendar feed: a private iCal subscription carrying a user's fixed
 * commitments (flights, stays, bookings). Activities are deliberately absent —
 * they reshuffle too often to belong in someone's calendar.
 *
 * Inputs carry only what the feed may show. Confirmation numbers have no field
 * here on purpose: the feed URL is a bearer secret that calendar providers
 * store and fetch from their own servers.
 */

export type FeedEvent = {
  uid: string
  title: string
  location?: string
  description?: string
} & (
  | { kind: "timed"; start: Date; end: Date }
  // Dates as YYYY-MM-DD; `end` is exclusive, as iCal expects.
  | { kind: "allDay"; start: string; end: string }
)

export interface FeedFlight {
  id: string
  tripId: string | null
  flightNumber: string
  flightDate: string
  airline: string | null
  departureAirport: string | null
  arrivalAirport: string | null
  departureTime: Date | null
  arrivalTime: Date | null
}

export interface FeedStay {
  id: string
  tripId: string
  name: string
  address: string | null
  checkIn: string
  checkOut: string
}

export interface FeedReservation {
  id: string
  tripId: string
  type: string
  source: string
  status: string
  name: string
  provider: string | null
  startDate: Date | null
  endDate: Date | null
}

export interface FeedInput {
  flights: FeedFlight[]
  stays: FeedStay[]
  reservations: FeedReservation[]
  tripNames: Map<string, string>
}

const UID_DOMAIN = "plantrip.my"
const ONE_HOUR_MS = 60 * 60 * 1000
/** How far a hand-typed flight time may sit from the tracked departure and still be that flight. */
const SAME_FLIGHT_MS = 12 * ONE_HOUR_MS

const RESERVATION_LABELS: Record<string, string> = {
  flight: "Flight",
  accommodation: "Stay",
  restaurant: "Restaurant",
  car_rental: "Car rental",
  activity: "Activity",
  transport: "Transport",
  other: "Booking",
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Optional text fields, present only when they have a value. */
function details(location: string | null | undefined, parts: Array<string | null | undefined>) {
  const description = parts.filter((p): p is string => Boolean(p)).join(" · ")
  return {
    ...(location ? { location } : {}),
    ...(description ? { description } : {}),
  }
}

function flightEvent(flight: FeedFlight, tripNames: Map<string, string>): FeedEvent {
  const route =
    flight.departureAirport && flight.arrivalAirport
      ? ` ${flight.departureAirport} → ${flight.arrivalAirport}`
      : ""
  const common = {
    uid: `flight-${flight.id}@${UID_DOMAIN}`,
    title: `Flight ${flight.flightNumber}${route}`,
    ...details(flight.departureAirport, [
      flight.airline,
      flight.tripId ? tripNames.get(flight.tripId) : null,
    ]),
  }
  if (!flight.departureTime) {
    return {
      ...common,
      kind: "allDay",
      start: flight.flightDate,
      end: nextDay(flight.flightDate),
    }
  }
  return {
    ...common,
    kind: "timed",
    start: flight.departureTime,
    end: flight.arrivalTime ?? new Date(flight.departureTime.getTime() + ONE_HOUR_MS),
  }
}

/**
 * Flight bookings that repeat a tracked flight. Nothing links the two, so each tracked flight
 * claims at most one: the closest in its trip. An unmatched booking stays, because a missing
 * flight is worse than a doubled one.
 */
function trackedBookingIds(flights: FeedFlight[], reservations: FeedReservation[]): Set<string> {
  const claimed = new Set<string>()
  for (const { tripId, departureTime } of flights) {
    if (!tripId || !departureTime) continue
    let closest: string | null = null
    let closestGap = SAME_FLIGHT_MS
    for (const r of reservations) {
      if (r.type !== "flight" || r.status === "cancelled" || r.tripId !== tripId) continue
      if (!r.startDate || claimed.has(r.id)) continue
      const gap = Math.abs(r.startDate.getTime() - departureTime.getTime())
      if (gap <= closestGap) {
        closest = r.id
        closestGap = gap
      }
    }
    if (closest) claimed.add(closest)
  }
  return claimed
}

export function buildFeedEvents({
  flights,
  stays,
  reservations,
  tripNames,
}: FeedInput): FeedEvent[] {
  const events: FeedEvent[] = flights.map((f) => flightEvent(f, tripNames))

  for (const stay of stays) {
    events.push({
      uid: `stay-${stay.id}@${UID_DOMAIN}`,
      kind: "allDay",
      title: `Stay: ${stay.name}`,
      start: stay.checkIn,
      // iCal's end is exclusive, so the day after check-out makes the bar reach
      // check-out day: a 4-night stay shows on 5 days, check-in to check-out.
      end: nextDay(stay.checkOut),
      ...details(stay.address, [tripNames.get(stay.tripId)]),
    })
  }

  const tracked = trackedBookingIds(flights, reservations)
  for (const r of reservations) {
    if (tracked.has(r.id)) continue
    // A stay-sourced booking duplicates the stay event above.
    if (r.source === "stay" || r.status === "cancelled" || !r.startDate) continue
    events.push({
      uid: `reservation-${r.id}@${UID_DOMAIN}`,
      kind: "timed",
      title: `${RESERVATION_LABELS[r.type] ?? "Booking"}: ${r.name}`,
      start: r.startDate,
      end: r.endDate ?? new Date(r.startDate.getTime() + ONE_HOUR_MS),
      ...details(null, [r.provider, tripNames.get(r.tripId)]),
    })
  }

  return events
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n")
}

/** RFC 5545 §3.1: fold at 75 octets, never inside a UTF-8 sequence. */
function fold(line: string): string {
  const out: string[] = []
  let current = ""
  let bytes = 0
  for (const char of line) {
    const size = Buffer.byteLength(char, "utf8")
    // Continuation lines start with a space, which counts toward their 75.
    const limit = out.length === 0 ? 75 : 74
    if (bytes + size > limit) {
      out.push(current)
      current = ""
      bytes = 0
    }
    current += char
    bytes += size
  }
  out.push(current)
  return out.join("\r\n ")
}

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")
}

function dateStamp(date: string): string {
  return date.replace(/-/g, "")
}

export function serializeICalendar(events: FeedEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Plantrip//Calendar feed//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Plantrip",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ]
  const stamp = utcStamp(now)
  for (const event of events) {
    lines.push("BEGIN:VEVENT", `UID:${event.uid}`, `DTSTAMP:${stamp}`)
    if (event.kind === "timed") {
      lines.push(`DTSTART:${utcStamp(event.start)}`, `DTEND:${utcStamp(event.end)}`)
    } else {
      lines.push(
        `DTSTART;VALUE=DATE:${dateStamp(event.start)}`,
        `DTEND;VALUE=DATE:${dateStamp(event.end)}`,
        "TRANSP:TRANSPARENT",
      )
    }
    lines.push(`SUMMARY:${escapeText(event.title)}`)
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`)
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`)
    lines.push("END:VEVENT")
  }
  lines.push("END:VCALENDAR")
  return `${lines.map(fold).join("\r\n")}\r\n`
}

export function generateFeedToken(): string {
  return randomBytes(32).toString("base64url")
}

export function hashFeedToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}
