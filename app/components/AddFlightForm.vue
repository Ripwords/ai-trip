<script setup lang="ts">
/**
 * The one form for adding a flight by number and date. On a trip it links the
 * new flight to that trip; on /flights it adds an unlinked flight.
 *
 * A flight number can fly several legs (AK179 is KIX → TPE → KUL). When it
 * does, a second step asks which leg the user is on before adding it.
 */
import { flightRoute, legTimes } from "../utils/flight-facts"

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
const problem = ref<string | null>(null)
const numberInput = ref<HTMLInputElement | null>(null)
const legList = ref<HTMLElement | null>(null)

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
  problem.value = null
}

async function focusNumber() {
  await nextTick()
  numberInput.value?.focus()
}

function goBack() {
  backToDetails()
  focusNumber()
}

watch([flightNumber, flightDate], backToDetails)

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
  const added = displayNumber.value
  flightNumber.value = ""
  flightDate.value = ""
  emit("added")
  toast.success(`${added} added`)
  await focusNumber()
}

async function addFlight() {
  if (adding.value || !flightNumber.value || !flightDate.value) return
  adding.value = true
  problem.value = null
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
      await nextTick()
      const radios = legList.value
      radios?.querySelector<HTMLInputElement>("input:checked, input")?.focus()
      return
    }
    await postFlight(undefined)
  } catch (e: unknown) {
    console.error("Failed to add flight:", e)
    problem.value = humanMessage(
      (e as { data?: { message?: string } }).data?.message,
      `Couldn't add ${displayNumber.value}. Check the number and date, then try again.`,
    )
  } finally {
    adding.value = false
  }
}
</script>

<template>
  <form
    class="flex flex-col gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    :class="{ 'sm:flex-row sm:flex-wrap sm:items-end': !picking }"
    @submit.prevent="addFlight"
  >
    <fieldset v-if="picking" ref="legList" class="flex flex-col gap-2">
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
          required
          :name="`${uid}-leg`"
          :value="leg.departureAirport"
          class="size-4 shrink-0 accent-terra-500"
        />
        <span class="flex min-w-0 flex-col">
          <span class="text-sm font-medium text-sand-900">
            {{ flightRoute(leg) }}
            <span class="font-normal text-sand-600">
              {{ legTimes(leg.departureTimeLocal, leg.arrivalTimeLocal) }}
            </span>
          </span>
          <span
            v-if="leg.departureAirportName && leg.arrivalAirportName"
            class="truncate text-sm text-sand-600"
          >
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
        <AppButton look="quiet" :disabled="adding" @click="goBack"> Back </AppButton>
        <AppButton type="submit" look="primary" :loading="adding" loading-text="Adding…">
          Add flight
        </AppButton>
      </div>
    </fieldset>
    <template v-else>
      <div class="flex-1">
        <label :for="numberId" class="mb-1 block text-sm font-medium text-sand-700">
          Flight number
        </label>
        <input
          :id="numberId"
          ref="numberInput"
          v-model="flightNumber"
          type="text"
          required
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="e.g. SQ638"
          class="min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 placeholder:text-sand-500 focus-ring"
        />
      </div>
      <div class="min-w-0 flex-1 overflow-hidden">
        <label :for="dateId" class="mb-1 block text-sm font-medium text-sand-700">Date</label>
        <input
          :id="dateId"
          v-model="flightDate"
          type="date"
          required
          class="min-h-11 w-full appearance-none rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 focus-ring"
        />
      </div>
      <AppButton
        type="submit"
        look="primary"
        :loading="adding"
        loading-text="Adding…"
        class="shrink-0"
      >
        Add flight
      </AppButton>
    </template>
    <p v-if="problem" role="alert" class="basis-full text-sm text-red-700">{{ problem }}</p>
  </form>
</template>
