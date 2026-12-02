import { deriveFlightFields, lookupFlightLegs } from "../../lib/flight-api"
import { suggestLeg } from "../../lib/flight-legs"
import { loadStoredFlights } from "../../lib/stored-flights"
import { flightLegsQuerySchema } from "../../utils/schemas"

/**
 * The legs a flight number flies on a date, for the add-flight form to ask
 * which one the user is on. Goes through the shared lookup cache, so the POST
 * that follows costs no second API call.
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const query = await getValidatedQuery(event, flightLegsQuerySchema.parse)

  const legs = await lookupFlightLegs(query.flightNumber, query.flightDate)
  const suggestion =
    legs.length > 1 ? suggestLeg(legs, await loadStoredFlights(session.user.id), query) : null

  return {
    legs: legs.map((leg) => {
      const derived = deriveFlightFields(leg.rawApiResponse)
      return {
        departureAirport: leg.departureAirport,
        arrivalAirport: leg.arrivalAirport,
        departureAirportName: derived.departureAirportName,
        arrivalAirportName: derived.arrivalAirportName,
        departureTimeLocal: derived.departureTimeLocal,
        arrivalTimeLocal: derived.arrivalTimeLocal,
      }
    }),
    suggestedDepartureAirport: suggestion?.departureAirport ?? legs[0]?.departureAirport ?? null,
    suggestionBasis: suggestion?.basis ?? null,
  }
})
