<script setup lang="ts">
/**
 * The one form for adding a flight by number and date. On a trip it links the
 * new flight to that trip; on /flights it adds an unlinked flight.
 *
 * A flight number can fly several legs (AK179 is KIX → TPE → KUL). When it
 * does, a second step asks which leg the user is on before adding it.
 */
const props = defineProps<{
  tripId?: string
}>()

const emit = defineEmits<{
  added: []
}>()

const uid = useId()
const numberId = `${uid}-flight-number`
const dateId = `${uid}-flight-date`

const flightNumber = ref("")
const flightDate = ref("")
const adding = ref(false)

function fetchLegs() {
  return $fetch("/api/flights/legs", {
    query: { flightNumber: flightNumber.value, flightDate: flightDate.value },
  })
}
type LegsResponse = Awaited<ReturnType<typeof fetchLegs>>
type FlightLeg = LegsResponse["legs"][number]

const legs = ref<FlightLeg[]>([])
const chosen = ref<string | null>(null)
const suggestedDepartureAirport = ref<string | null>(null)
const suggestionBasis = ref<LegsResponse["suggestionBasis"]>(null)
const suggestionNote = computed(() => {
  const basis = suggestionBasis.value
  if (!basis) return null
  return basis.relation === "continues"
    ? `Continues from your ${basis.flightNumber}`
    : `Connects to your ${basis.flightNumber}`
})
const picking = computed(() => legs.value.length > 1)
const displayNumber = computed(() => flightNumber.value.toUpperCase().replace(/\s/g, ""))

function backToDetails() {
  legs.value = []
  chosen.value = null
  suggestedDepartureAirport.value = null
  suggestionBasis.value = null
}

watch([flightNumber, flightDate], backToDetails)

/** "2027-01-04 13:25+09:00" → "13:25", the airport's own clock. */
function localClock(timeLocal: string | null): string {
  return timeLocal?.slice(11, 16) ?? "--:--"
}

const toast = useToast()

async function postFlight(departureAirport: string | undefined) {
  await $fetch("/api/flights", {
    method: "POST",
    body: {
      flightNumber: flightNumber.value,
      flightDate: flightDate.value,
      tripId: props.tripId,
      departureAirport,
    },
  })
  flightNumber.value = ""
  flightDate.value = ""
  emit("added")
}

async function addFlight() {
  if (!flightNumber.value || !flightDate.value) return
  adding.value = true
  try {
    if (picking.value) {
      if (chosen.value) await postFlight(chosen.value)
      return
    }
    const found = await fetchLegs()
    if (found.legs.length > 1) {
      legs.value = found.legs
      chosen.value = found.suggestedDepartureAirport
      suggestedDepartureAirport.value = found.suggestedDepartureAirport
      suggestionBasis.value = found.suggestionBasis
      return
    }
    await postFlight(undefined)
  } catch (e: unknown) {
    console.error("Failed to add flight:", e)
    toast.error("Could not add the flight. Check the flight number and try again.")
  } finally {
    adding.value = false
  }
}
</script>

<template>
  <form
    class="flex flex-col gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    :class="{ 'sm:flex-row sm:items-end': !picking }"
    @submit.prevent="addFlight"
  >
    <fieldset v-if="picking" class="flex flex-col gap-2">
      <legend class="mb-2 text-sm font-medium text-sand-900">
        {{ displayNumber }} has {{ legs.length }} legs. Which one are you on?
      </legend>
      <label
        v-for="leg in legs"
        :key="leg.departureAirport ?? ''"
        class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 has-checked:border-terra-400"
      >
        <input
          v-model="chosen"
          type="radio"
          :name="`${uid}-leg`"
          :value="leg.departureAirport"
          class="size-4 shrink-0 accent-terra-500"
        />
        <span class="flex min-w-0 flex-col">
          <span class="text-sm font-medium text-sand-900">
            {{ leg.departureAirport }} → {{ leg.arrivalAirport }}
            <span class="font-normal text-sand-600">
              {{ localClock(leg.departureTimeLocal) }}–{{ localClock(leg.arrivalTimeLocal) }}
            </span>
          </span>
          <span class="truncate text-sm text-sand-600">
            {{ leg.departureAirportName }} to {{ leg.arrivalAirportName }}
          </span>
          <span
            v-if="suggestionBasis && leg.departureAirport === suggestedDepartureAirport"
            class="text-sm italic text-sand-600"
          >
            {{ suggestionNote }}
          </span>
        </span>
      </label>
      <div class="mt-1 flex gap-2">
        <button
          type="button"
          class="min-h-11 rounded-xl border border-sand-200 px-5 text-sm font-medium text-sand-700 transition hover:bg-sand-50"
          @click="backToDetails"
        >
          Back
        </button>
        <button
          type="submit"
          :disabled="adding || !chosen"
          class="min-h-11 rounded-xl bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50"
        >
          {{ adding ? "Adding..." : "Add flight" }}
        </button>
      </div>
    </fieldset>
    <template v-else>
      <div class="flex-1">
        <label :for="numberId" class="mb-1 block text-xs font-medium text-sand-600">
          Flight number
        </label>
        <input
          :id="numberId"
          v-model="flightNumber"
          type="text"
          placeholder="e.g. SQ638"
          class="min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 placeholder:text-sand-500 focus:border-terra-400 focus:outline-none"
        />
      </div>
      <div class="min-w-0 flex-1 overflow-hidden">
        <label :for="dateId" class="mb-1 block text-xs font-medium text-sand-600">Date</label>
        <input
          :id="dateId"
          v-model="flightDate"
          type="date"
          class="min-h-11 w-full appearance-none rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 focus:border-terra-400 focus:outline-none"
        />
      </div>
      <button
        type="submit"
        :disabled="adding || !flightNumber || !flightDate"
        class="min-h-11 shrink-0 rounded-xl bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50"
      >
        {{ adding ? "Adding..." : "Add Flight" }}
      </button>
    </template>
  </form>
</template>
