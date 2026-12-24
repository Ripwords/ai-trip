import { sceneForCountry, type SceneKind } from "./travel-scene"
import { flightRoute } from "./flight-facts"
import { countryByAlpha2 } from "#shared/utils/countries"
import { iataToCountry } from "./iata-to-country"
import { compareFlightsByDeparture } from "#shared/utils/flight-order"
import { connectionMinutes } from "#shared/utils/flight-times"

const DAY_MS = 24 * 60 * 60 * 1000
const PRE_TRIP_WINDOW_DAYS = 7

export interface DashboardTrip {
  id: string
  destination: string
  countryCode?: string | null
  startDate: string
  endDate: string
  status?: string | null
  days?: { accommodationName?: string | null }[]
}

export interface DashboardFlight {
  id: string
  tripId?: string | null
  flightNumber: string
  flightDate: string
  departureAirport: string | null
  arrivalAirport: string | null
  departureTime: string | null
  arrivalTime: string | null
  /**
   * The booked pair and the operated pair, kept apart. `departureTime` and
   * `arrivalTime` above coalesce them per end, which is safe to display and
   * unsafe to subtract.
   */
  scheduledDepartureTime: string | null
  actualDepartureTime: string | null
  scheduledArrivalTime: string | null
  actualArrivalTime: string | null
  /** IANA zones of each airport. Null or absent shows the viewer's zone. */
  departureTimeZone?: string | null
  arrivalTimeZone?: string | null
  terminal?: string | null
  gate?: string | null
  status?: string | null
}

export interface DashboardPassport {
  countryCode: string
  expiryDate: string | null
  isDefault?: boolean
}

export interface DashboardVisaInfo {
  visaStatus: string
  maxStayDays: number | null
}

export type BriefingTone = "good" | "info" | "warn"

export interface BriefingSignal {
  key: string
  title: string
  detail: string
  tone: BriefingTone
  icon: string
  to?: string
}

export interface BriefingChip {
  label: string
  tone?: BriefingTone
}

export interface PreTripBriefing {
  tripId: string
  destination: string
  journeyKind: TripJourneyKind
  journeyLabel: string
  daysUntil: number
  departureDate: string
  startDate: string
  endDate: string
  summary: string
  chips: BriefingChip[]
  signals: BriefingSignal[]
  scene: SceneKind
}

export type TripJourneyKind = "outbound" | "homebound"

export function daysUntilDate(date: string, today = new Date()): number {
  const target = parseDateOnly(date)
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((target.getTime() - startOfToday.getTime()) / DAY_MS)
}

export function getPreTripCandidate<T extends DashboardTrip>(
  trips: T[] | null | undefined,
  today = new Date(),
  flights: DashboardFlight[] | null | undefined = [],
): T | null {
  if (!trips?.length) return null

  return (
    trips
      .filter((trip) => {
        if (trip.status === "cancelled") return false
        const daysUntil = daysUntilDate(effectiveTravelDate(trip, flights), today)
        return daysUntil >= 0 && daysUntil <= PRE_TRIP_WINDOW_DAYS
      })
      .toSorted((a, b) =>
        effectiveTravelDate(a, flights).localeCompare(effectiveTravelDate(b, flights)),
      )[0] ?? null
  )
}

export function buildPreTripBriefing(input: {
  trip: DashboardTrip | null | undefined
  flights?: DashboardFlight[] | null
  /** Null while they aren't known, so nobody is told to add a passport they already have. */
  passports?: DashboardPassport[] | null
  visaByCountry?: Record<string, DashboardVisaInfo> | null
  today?: Date
}): PreTripBriefing | null {
  const { trip, flights = [], passports = [], visaByCountry = null, today = new Date() } = input
  if (!trip) return null
  if (trip.status === "cancelled") return null

  const tripFlights = flights
    ?.filter((flight) => flight.tripId === trip.id)
    .toSorted(compareFlightsByDeparture)
  const outboundFlights = buildOutboundFlightChain(tripFlights || [])
  const departureDate = effectiveTravelDate(trip, tripFlights)
  const daysUntil = daysUntilDate(departureDate, today)
  if (daysUntil < 0 || daysUntil > PRE_TRIP_WINDOW_DAYS) return null

  const nextFlight =
    outboundFlights.find((flight) => flight.flightDate >= dateKey(today)) ?? outboundFlights[0]
  const defaultPassport =
    passports?.find((passport) => passport.isDefault) ?? passports?.[0] ?? null
  const journeyKind = getTripJourneyKind(tripFlights ?? [], defaultPassport, trip.countryCode)
  const itineraryCountries = deriveArrivalCountries(outboundFlights)
  const finalCountry = itineraryCountries.at(-1) ?? null
  const layoverCountries = unique(
    itineraryCountries.slice(0, -1).filter((country) => country !== finalCountry),
  )
  const hasAccommodation = !!trip.days?.some((day) => day.accommodationName)

  const signals = compact<BriefingSignal>([
    passports
      ? buildVisaSignal({ defaultPassport, finalCountry, layoverCountries, visaByCountry })
      : null,
    defaultPassport ? buildPassportSignal(defaultPassport, trip.endDate) : null,
    buildFlightSignal(nextFlight),
    buildStaySignal(hasAccommodation),
  ]).slice(0, 3)

  const chips = compact<BriefingChip>([
    nextFlight ? { label: flightRoute(nextFlight) ?? nextFlight.flightNumber } : null,
    nextFlight?.terminal ? { label: `Terminal ${nextFlight.terminal}` } : null,
    layoverCountries.length > 0
      ? { label: `Layover: ${layoverCountries.join(", ")}`, tone: "warn" }
      : null,
  ]).slice(0, 4)

  return {
    tripId: trip.id,
    destination: trip.destination,
    journeyKind,
    journeyLabel: journeyKind === "homebound" ? "Going home" : "Next trip briefing",
    daysUntil,
    departureDate,
    startDate: trip.startDate,
    endDate: trip.endDate,
    summary: buildSummary({ nextFlight, signals }),
    chips,
    signals,
    scene: nextFlight && daysUntil <= 1 ? "sky" : sceneForCountry(trip.countryCode),
  }
}

export function getTripJourneyKind(
  flights: DashboardFlight[] | null | undefined,
  defaultPassport: { countryCode: string } | null | undefined,
  tripCountryCode?: string | null,
): TripJourneyKind {
  if (!defaultPassport?.countryCode || !flights?.length) return "outbound"
  if (tripCountryCode && tripCountryCode !== defaultPassport.countryCode) return "outbound"
  const lastFlight = flights.toSorted(compareFlightsByDeparture).at(-1)
  const arrivalCountry = lastFlight?.arrivalAirport
    ? iataToCountry[lastFlight.arrivalAirport]
    : null
  return arrivalCountry === defaultPassport.countryCode ? "homebound" : "outbound"
}

function buildVisaSignal(input: {
  defaultPassport: DashboardPassport | null
  finalCountry: string | null
  layoverCountries: string[]
  visaByCountry: Record<string, DashboardVisaInfo> | null
}): BriefingSignal {
  const { defaultPassport, finalCountry, layoverCountries, visaByCountry } = input
  if (!defaultPassport) {
    return {
      key: "passport-missing",
      title: "Add passport",
      detail: "Needed for visa checks before departure.",
      tone: "warn",
      icon: "material-symbols:passport",
      to: "/settings",
    }
  }
  if (!finalCountry && layoverCountries.length === 0) {
    return {
      key: "visa-missing-route",
      title: "Visa not checked",
      detail: "Link flight details to infer destination and layovers.",
      tone: "info",
      icon: "lucide:shield-question",
      to: "/flights",
    }
  }

  const destinationIssue = finalCountry
    ? visaNeedsReview(visaByCountry?.[finalCountry]?.visaStatus)
    : false
  const layoverIssues = layoverCountries.filter((country) =>
    visaNeedsReview(visaByCountry?.[country]?.visaStatus),
  )

  if (destinationIssue && finalCountry) {
    return {
      key: "visa-destination",
      title: "Visa review needed",
      detail: `Check ${countryName(finalCountry)} requirements before departure.`,
      tone: "warn",
      icon: "lucide:shield-alert",
      to: "/flights",
    }
  }

  if (layoverIssues.length > 0) {
    return {
      key: "visa-layover",
      title: "Layover visa check",
      detail: `${layoverIssues.map(countryName).join(", ")} if leaving the airport.`,
      tone: "warn",
      icon: "lucide:shield-alert",
      to: "/flights",
    }
  }

  return {
    key: "visa-clear",
    title: "Visa looks clear",
    detail: finalCountry
      ? `${countryName(finalCountry)} checked for your passport.`
      : "No visa issue found.",
    tone: "good",
    icon: "lucide:shield-check",
    to: "/flights",
  }
}

function buildPassportSignal(passport: DashboardPassport, tripEndDate: string): BriefingSignal {
  if (!passport.expiryDate) {
    return {
      key: "passport-expiry-missing",
      title: "Passport expiry missing",
      detail: "Add the expiry date for better readiness checks.",
      tone: "warn",
      icon: "material-symbols:passport",
      to: "/settings",
    }
  }

  const expiry = parseDateOnly(passport.expiryDate)
  const tripEnd = parseDateOnly(tripEndDate)
  const sixMonthsAfterTrip = new Date(tripEnd)
  sixMonthsAfterTrip.setMonth(sixMonthsAfterTrip.getMonth() + 6)

  if (expiry <= tripEnd) {
    return {
      key: "passport-expired",
      title: "Passport expires soon",
      detail: "Expiry falls before this trip ends.",
      tone: "warn",
      icon: "material-symbols:passport",
      to: "/settings",
    }
  }

  if (expiry < sixMonthsAfterTrip) {
    return {
      key: "passport-six-months",
      title: "Passport validity check",
      detail: "Some destinations expect 6 months validity after travel.",
      tone: "warn",
      icon: "material-symbols:passport",
      to: "/settings",
    }
  }

  return {
    key: "passport-ready",
    title: "Passport ready",
    detail: "Default passport remains valid after the trip.",
    tone: "good",
    icon: "material-symbols:passport",
    to: "/settings",
  }
}

function buildFlightSignal(flight: DashboardFlight | undefined): BriefingSignal {
  if (!flight) {
    return {
      key: "flight-missing",
      title: "Add flight details",
      detail: "Link a flight for departure and layover readiness.",
      tone: "info",
      icon: "lucide:plane",
      to: "/flights",
    }
  }

  return {
    key: "flight-saved",
    title: "Flight saved",
    detail: `${[flight.flightNumber, flightRoute(flight)].filter(Boolean).join(" ")}${formatFlightTime(flight.departureTime, flight.departureTimeZone)}`,
    tone: "info",
    icon: "lucide:plane",
    to: "/flights",
  }
}

function buildStaySignal(hasAccommodation: boolean): BriefingSignal {
  return hasAccommodation
    ? {
        key: "stay-saved",
        title: "Stay saved",
        detail: "Accommodation is set on the itinerary.",
        tone: "info",
        icon: "lucide:bed",
      }
    : {
        key: "stay-missing",
        title: "Add stay details",
        detail: "Save accommodation so arrival day is easier.",
        tone: "info",
        icon: "lucide:bed",
      }
}

function buildSummary(input: {
  nextFlight: DashboardFlight | undefined
  signals: BriefingSignal[]
}): string {
  const { nextFlight, signals } = input
  const issue = signals.find((signal) => signal.tone === "warn")
  const flightLine = nextFlight
    ? `${nextFlight.flightNumber} leaves ${nextFlight.departureAirport ?? "your departure airport"}${formatFlightTime(nextFlight.departureTime, nextFlight.departureTimeZone)}.`
    : ""
  // The heading already counts down and the signals already list what needs doing.
  return issue ? flightLine : `${flightLine} Key travel details look ready.`.trim()
}

function deriveArrivalCountries(flights: DashboardFlight[]): string[] {
  return unique(
    flights
      .map((flight) => (flight.arrivalAirport ? iataToCountry[flight.arrivalAirport] : null))
      .filter((country): country is string => !!country),
  )
}

function buildOutboundFlightChain(flights: DashboardFlight[]): DashboardFlight[] {
  const [first, ...rest] = flights
  if (!first) return []

  const chain = [first]
  let current = first
  for (const flight of rest) {
    if (
      current.arrivalAirport &&
      flight.departureAirport &&
      current.arrivalAirport !== flight.departureAirport
    ) {
      break
    }
    if (!isLikelyConnection(current, flight)) break

    chain.push(flight)
    current = flight
  }
  return chain
}

const MAX_CONNECTION_MINUTES = 36 * 60

function isLikelyConnection(previous: DashboardFlight, next: DashboardFlight): boolean {
  const gap =
    connectionMinutes(previous, next, "actual") ?? connectionMinutes(previous, next, "scheduled")
  if (gap !== null) {
    return gap >= 0 && gap <= MAX_CONNECTION_MINUTES
  }

  const dayGap =
    (parseDateOnly(next.flightDate).getTime() - parseDateOnly(previous.flightDate).getTime()) /
    DAY_MS
  return dayGap >= 0 && dayGap <= 1
}

function effectiveTravelDate(
  trip: DashboardTrip,
  flights: DashboardFlight[] | null | undefined,
): string {
  const firstFlight = flights
    ?.filter((flight) => flight.tripId === trip.id)
    .toSorted(compareFlightsByDeparture)[0]
  if (firstFlight && firstFlight.flightDate < trip.startDate) return firstFlight.flightDate
  return trip.startDate
}

function formatFlightTime(value: string | null, timeZone: string | null | undefined): string {
  if (!value) return ""
  return ` at ${new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timeZone ?? undefined,
  }).format(new Date(value))}`
}

function visaNeedsReview(status: string | undefined): boolean {
  return !status || status === "unknown" || status === "visa-required" || status === "evisa"
}

function countryName(code: string): string {
  return countryByAlpha2.get(code)?.name ?? code
}

function dateKey(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year!, month! - 1, day)
}

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items))
}

function compact<T>(items: (T | null | undefined)[]): T[] {
  return items.filter((item): item is T => item != null)
}

const MIN_ACTIVITIES_FOR_COUNTDOWN = 3

export interface CountdownTrip {
  id: string
  startDate: string
  status?: string | null
  days?: { activities?: unknown[] | null }[] | null
}

/**
 * The trip the dashboard counts down to: the soonest one not yet started that
 * is real enough to count on — a linked flight, or a few planned activities.
 */
export function getCountdownTrip<T extends CountdownTrip>(
  trips: T[] | null | undefined,
  flights: { tripId?: string | null }[] | null | undefined,
  today: string,
): T | null {
  if (!trips?.length) return null
  const tripsWithFlights = new Set(flights?.map((flight) => flight.tripId))

  return (
    trips
      .filter((trip) => trip.status !== "cancelled" && trip.startDate > today)
      .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
      .find((trip) => {
        if (tripsWithFlights.has(trip.id)) return true
        const activityCount =
          trip.days?.reduce((sum, day) => sum + (day.activities?.length ?? 0), 0) ?? 0
        return activityCount >= MIN_ACTIVITIES_FOR_COUNTDOWN
      }) ?? null
  )
}
