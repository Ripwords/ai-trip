<script setup lang="ts">
import { iataToCountry } from "../utils/iata-to-country"
import { delayNotes, formatDuration } from "../utils/flight-facts"
import { blockMinutes, hasFlown } from "#shared/utils/flight-times"
import { normalizeFlightStatus, type FlightStatus } from "#shared/utils/flight-status"

interface Flight {
  id: string
  flightNumber: string
  flightDate: string
  airline?: string | null
  departureAirport: string | null
  arrivalAirport: string | null
  departureTime: string | null
  arrivalTime: string | null
  scheduledDepartureTime: string | null
  actualDepartureTime: string | null
  scheduledArrivalTime: string | null
  actualArrivalTime: string | null
  departureTimeZone?: string | null
  arrivalTimeZone?: string | null
  terminal?: string | null
  gate?: string | null
  status?: string
  tripId?: string | null
  trip?: { id: string; destination: string } | null
}

const props = defineProps<{
  flight: Flight
  /** On the Flights page a flight can be put in a trip; inside a trip it already is. */
  showLinkToTrip?: boolean
  hideVisaBadge?: boolean
}>()

const emit = defineEmits<{
  pickTrip: [flightId: string]
  removeFromTrip: [flightId: string]
  delete: [flightId: string]
}>()

const statusConfig: Record<FlightStatus, { label: string; color: string }> = {
  scheduled: {
    label: "Scheduled",
    color: "bg-sand-100 text-sand-700",
  },
  departed: {
    label: "In the air",
    color: "bg-sand-100 text-sand-700",
  },
  diverted: {
    label: "Diverted",
    color: "bg-amber-100 text-amber-700",
  },
  delayed: {
    label: "Delayed",
    color: "bg-amber-100 text-amber-700",
  },
  landed: {
    label: "Landed",
    color: "bg-forest-100 text-forest-700",
  },
  cancelled: {
    label: "Cancelled",
    color: "bg-red-50 text-red-700",
  },
}

const statusBadge = computed(() => statusConfig[normalizeFlightStatus(props.flight.status)])

// Extract the airline designator from the flight number. Match either a
// 3-letter ICAO prefix (e.g. "UAE" in "UAE342" — common for Flighty imports
// that we couldn't resolve via Wikidata) or a 2-char IATA prefix
// (e.g. "TR" in "TR638", "D7" in "D7523" — the canonical form for everything
// else in the system).
const airlineCode = computed(() => {
  const num = props.flight.flightNumber
  const icao = num.match(/^([A-Z]{3})\d/i)
  if (icao?.[1]) return { code: icao[1].toUpperCase(), kind: "icao" as const }
  const iata = num.match(/^([A-Z\d]{2})\d/i)
  if (iata?.[1]) return { code: iata[1].toUpperCase(), kind: "iata" as const }
  return null
})

// Logo sources, tried in order. ICAO codes route to a free jsDelivr-served
// repo with 900+ ICAO-keyed PNGs; IATA codes use the two airlabs/avs.io CDNs.
const logoSourceIdx = ref(0)
const airlineLogoUrl = computed(() => {
  if (!airlineCode.value) return null
  const { code, kind } = airlineCode.value
  const sources =
    kind === "icao"
      ? [`https://cdn.jsdelivr.net/gh/sexym0nk3y/airline-logos@main/logos/${code}.png`]
      : [`https://airlabs.co/img/airline/m/${code}.png`, `https://pics.avs.io/60/60/${code}.png`]
  return sources[logoSourceIdx.value] ?? null
})

function onLogoError() {
  logoSourceIdx.value++
}

const flown = computed(() => hasFlown(props.flight))
const block = computed(() => blockMinutes(props.flight))
const notes = computed(() => delayNotes(props.flight))

const hasDeparture = computed(() =>
  Boolean(props.flight.departureAirport || props.flight.departureTime),
)
const hasArrival = computed(() => Boolean(props.flight.arrivalAirport || props.flight.arrivalTime))
const hasBothEnds = computed(() => hasDeparture.value && hasArrival.value)

const arrivalCountry = computed(() => {
  if (!props.flight.arrivalAirport) return null
  return iataToCountry[props.flight.arrivalAirport] ?? null
})
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-5 transition hover:shadow-md">
    <!-- Header: airline logo + name + flight number + status -->
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <img
          v-if="airlineLogoUrl"
          :key="airlineLogoUrl"
          :src="airlineLogoUrl"
          alt=""
          class="h-8 w-8 shrink-0 rounded-lg object-contain"
          @error="onLogoError"
        />
        <div
          v-else
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sand-100"
        >
          <Icon name="lucide:plane" class="h-4 w-4 text-sand-400" />
        </div>
        <div class="min-w-0">
          <p v-if="flight.airline" class="text-sm text-sand-600">{{ flight.airline }}</p>
          <p class="font-display text-lg text-sand-900">
            {{ flight.flightNumber }}
          </p>
        </div>
      </div>
      <div class="-mt-2 flex items-center gap-2">
        <span
          class="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium"
          :class="statusBadge.color"
        >
          {{ statusBadge.label }}
        </span>
        <AppButton
          look="quiet"
          icon="lucide:trash-2"
          :label="`Delete ${flight.flightNumber}`"
          class="-mr-2"
          @click="emit('delete', flight.id)"
        />
      </div>
    </div>

    <!-- Route: departure → arrival, leaving out whatever isn't known -->
    <div v-if="hasDeparture || hasArrival" class="mt-4 flex items-center gap-3">
      <div v-if="hasDeparture">
        <p v-if="flight.departureAirport" class="font-display text-xl text-sand-900">
          {{ flight.departureAirport }}
        </p>
        <p v-if="flight.departureTime" class="text-sm text-sand-600">
          <span :class="hasBothEnds && 'sr-only'">Leaves&nbsp;</span>
          <NuxtTime
            :datetime="flight.departureTime"
            :time-zone="flight.departureTimeZone ?? undefined"
            locale="en-US"
            hour="2-digit"
            minute="2-digit"
          />
        </p>
        <p v-else-if="!hasBothEnds" class="text-sm text-sand-600">Departure</p>
      </div>
      <div v-if="hasBothEnds" class="flex flex-1 items-center" aria-hidden="true">
        <div class="h-px flex-1 bg-sand-200" />
        <Icon name="lucide:plane" class="mx-2 h-4 w-4 text-sand-400" />
        <div class="h-px flex-1 bg-sand-200" />
      </div>
      <div v-if="hasArrival">
        <p v-if="flight.arrivalAirport" class="font-display text-xl text-sand-900">
          {{ flight.arrivalAirport }}
        </p>
        <p v-if="flight.arrivalTime" class="text-sm text-sand-600">
          <span :class="hasBothEnds && 'sr-only'">Lands&nbsp;</span>
          <NuxtTime
            :datetime="flight.arrivalTime"
            :time-zone="flight.arrivalTimeZone ?? undefined"
            locale="en-US"
            hour="2-digit"
            minute="2-digit"
          />
        </p>
        <p v-else-if="!hasBothEnds" class="text-sm text-sand-600">Arrival</p>
      </div>
    </div>

    <!-- Date + terminal/gate + visa -->
    <div class="mt-4 flex flex-wrap items-center gap-2 text-sm text-sand-600">
      <span
        ><NuxtTime
          :datetime="flight.flightDate + 'T00:00:00Z'"
          time-zone="UTC"
          locale="en-US"
          weekday="short"
          month="short"
          day="numeric"
      /></span>
      <span v-if="flight.terminal">· Terminal {{ flight.terminal }}</span>
      <span v-if="flight.gate">· Gate {{ flight.gate }}</span>
      <VisaBadge v-if="arrivalCountry && !hideVisaBadge" :destination-country="arrivalCountry" />
    </div>

    <!-- What actually happened, once the leg has operated -->
    <div v-if="flown" class="mt-2 space-y-1">
      <p v-if="block" class="text-sm text-sand-600">
        {{ formatDuration(block.minutes) }} gate to gate
      </p>
      <p
        v-for="note in notes"
        :key="note.label"
        class="text-sm"
        :class="note.tone === 'late' ? 'text-amber-700' : 'text-forest-700'"
      >
        {{ note.label }} · scheduled
        <NuxtTime
          :datetime="note.scheduledTime"
          :time-zone="note.timeZone ?? undefined"
          locale="en-US"
          hour="2-digit"
          minute="2-digit"
        />
      </p>
    </div>

    <!-- Trip link -->
    <div v-if="flight.trip" class="mt-3 flex flex-wrap items-center gap-2">
      <AppButton :to="`/trips/${flight.trip.id}`" icon="lucide:map-pin" class="min-w-0">
        <span class="truncate">{{ flight.trip.destination }}</span>
      </AppButton>
      <AppButton v-if="showLinkToTrip" look="quiet" @click="emit('removeFromTrip', flight.id)">
        Remove from trip
      </AppButton>
    </div>
    <div v-else-if="showLinkToTrip" class="mt-3">
      <AppButton icon="lucide:link" @click="emit('pickTrip', flight.id)">Add to trip</AppButton>
    </div>
  </div>
</template>
