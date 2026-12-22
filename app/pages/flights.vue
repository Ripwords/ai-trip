<script setup lang="ts">
import { deleteFlightPrompt } from "../utils/flight-facts"
import { compareFlightsByDeparture, isUpcomingFlight } from "#shared/utils/flight-order"

definePageMeta({ layout: "app", keepalive: true })
useSeoMeta({
  title: "Flights",
  description: "Track your flight details, gates, and visa requirements.",
})

interface Flight {
  id: string
  flightNumber: string
  flightDate: string
  airline: string | null
  departureAirport: string | null
  arrivalAirport: string | null
  departureTime: string | null
  arrivalTime: string | null
  scheduledDepartureTime: string | null
  actualDepartureTime: string | null
  scheduledArrivalTime: string | null
  actualArrivalTime: string | null
  departureTimeZone: string | null
  arrivalTimeZone: string | null
  terminal: string | null
  gate: string | null
  status: string
  tripId: string | null
  trip?: { id: string; destination: string } | null
}

const { data: flights, error: flightsError, refresh } = useLazyFetch<Flight[]>("/api/flights")
const toast = useToast()
const { confirm } = useConfirm()

useKeepLastLoaded(flights, flightsError, () =>
  toast.error("Couldn't refresh your flights. Showing the last loaded list."),
)

useFreshOnReturn(() => void refresh())

const find = (id: string) => flights.value?.find((flight) => flight.id === id)

const pickingId = ref<string | null>(null)
const pickingFlight = computed(() => (pickingId.value && find(pickingId.value)) || null)

async function setTrip(flight: Flight, trip: { id: string; destination: string } | null) {
  const from = flight.trip?.destination
  try {
    await $fetch(`/api/flights/${flight.id}`, {
      method: "PATCH",
      body: { tripId: trip?.id ?? null },
    })
  } catch (e: unknown) {
    console.error("Failed to change a flight's trip:", e)
    toast.error(
      trip
        ? `Couldn't add ${flight.flightNumber} to ${trip.destination}. Please try again.`
        : `Couldn't remove ${flight.flightNumber} from the trip. Please try again.`,
    )
    return
  }
  toast.success(
    trip
      ? `${flight.flightNumber} added to ${trip.destination}`
      : `${flight.flightNumber} removed from ${from ?? "the trip"}`,
  )
  await refresh()
}

function onTripPicked(trip: { id: string; destination: string }) {
  const flight = pickingFlight.value
  pickingId.value = null
  if (flight) setTrip(flight, trip)
}

function removeFromTrip(id: string) {
  const flight = find(id)
  if (flight) setTrip(flight, null)
}

async function deleteFlight(id: string) {
  const flight = find(id)
  if (!flight) return
  const ok = await confirm({
    ...deleteFlightPrompt(flight),
    confirmText: "Delete flight",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/flights/${id}`, { method: "DELETE" })
  } catch (e: unknown) {
    console.error("Failed to delete flight:", e)
    toast.error(`Couldn't delete ${flight.flightNumber}. Please try again.`)
    return
  }
  toast.success(`${flight.flightNumber} deleted`)
  await refresh()
}

const today = useCalendarToday()

const upcomingFlights = computed(() =>
  (flights.value ?? [])
    .filter((f) => isUpcomingFlight(f, today.value))
    .toSorted(compareFlightsByDeparture),
)

const pastFlights = computed(() =>
  (flights.value ?? [])
    .filter((f) => !isUpcomingFlight(f, today.value))
    .toSorted((a, b) => -compareFlightsByDeparture(a, b)),
)

const PAGE = 5
const upcomingShown = ref(PAGE)
const pastShown = ref(PAGE)
const showPast = ref(false)
const showImportModal = ref(false)
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="font-display text-2xl text-sand-900">Flights</h1>
      <AppButton icon="lucide:upload" @click="showImportModal = true"
        >Import from Flighty</AppButton
      >
    </div>

    <AddFlightForm @added="refresh" />

    <div
      v-if="flightsError && !flights"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    >
      <p class="min-w-0 text-sm text-sand-700">Couldn't load your flights.</p>
      <AppButton look="primary" @click="refresh()">Try again</AppButton>
    </div>

    <SkeletonFlights v-else-if="!flights" />

    <div
      v-else-if="!flights.length"
      class="rounded-2xl border border-dashed border-sand-300 px-5 py-10 text-center"
    >
      <Icon name="lucide:plane" class="mx-auto h-10 w-10 text-sand-400" aria-hidden="true" />
      <p class="mt-3 text-sm text-sand-700">
        No flights yet. Add one above to see its times, terminal and gate here.
      </p>
    </div>

    <template v-else>
      <section>
        <h2 class="mb-3 text-sm font-semibold text-sand-700">
          Upcoming<template v-if="upcomingFlights.length"> ({{ upcomingFlights.length }})</template>
        </h2>
        <p v-if="!upcomingFlights.length" class="text-sm text-sand-600">No upcoming flights.</p>
        <div v-else class="space-y-3">
          <FlightCard
            v-for="flight in upcomingFlights.slice(0, upcomingShown)"
            :key="flight.id"
            :flight="flight"
            show-link-to-trip
            @pick-trip="pickingId = $event"
            @remove-from-trip="removeFromTrip"
            @delete="deleteFlight"
          />
          <AppButton
            v-if="upcomingFlights.length > upcomingShown"
            block
            @click="upcomingShown += PAGE"
          >
            Show more flights
          </AppButton>
        </div>
      </section>

      <section v-if="pastFlights.length">
        <AppButton
          look="quiet"
          :icon="showPast ? 'lucide:chevron-down' : 'lucide:chevron-right'"
          :aria-expanded="showPast"
          class="-ml-4"
          @click="showPast = !showPast"
        >
          Past flights ({{ pastFlights.length }})
        </AppButton>
        <div v-if="showPast" class="mt-3 space-y-3">
          <FlightCard
            v-for="flight in pastFlights.slice(0, pastShown)"
            :key="flight.id"
            :flight="flight"
            show-link-to-trip
            @pick-trip="pickingId = $event"
            @remove-from-trip="removeFromTrip"
            @delete="deleteFlight"
          />
          <AppButton v-if="pastFlights.length > pastShown" block @click="pastShown += PAGE">
            Show more flights
          </AppButton>
        </div>
      </section>
    </template>

    <TripPickerModal :flight="pickingFlight" @select="onTripPicked" @close="pickingId = null" />
    <ImportFlightyModal
      :open="showImportModal"
      @close="showImportModal = false"
      @imported="refresh()"
    />
  </div>
</template>
