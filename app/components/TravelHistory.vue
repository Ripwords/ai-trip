<script setup lang="ts">
import { buildPassportHistory, splitYearChips } from "#shared/utils/passport-history"
import type { PassportFlight, PassportVisitedCountry } from "#shared/utils/passport-history"
import { buildPassportRenewals, needsRenewalAttention } from "../utils/passport-renewal"
import type { RenewalPassport } from "../utils/passport-renewal"

const props = defineProps<{
  visited: PassportVisitedCountry[] | null | undefined
  visitedFailed: boolean
  passports: RenewalPassport[] | null | undefined
  passportsFailed: boolean
}>()

const emit = defineEmits<{ "retry-visited": []; "retry-passports": [] }>()

const {
  data: flights,
  error: flightsError,
  refresh: refreshFlights,
} = useLazyFetch<PassportFlight[]>("/api/flights")

const noFlights = computed(() => !!flightsError.value && !flights.value)
const noVisited = computed(() => props.visitedFailed && !props.visited)
const isLoading = computed(
  () => (!flights.value && !noFlights.value) || (!props.visited && !noVisited.value),
)

function retryAll() {
  refreshFlights()
  emit("retry-visited")
}

const selectedYear = ref<number | null>(null)

const history = computed(() =>
  buildPassportHistory({
    flights: flights.value ?? [],
    visitedCountries: props.visited ?? [],
    year: selectedYear.value,
    recentFlightLimit: 4,
  }),
)

const hasAnyData = computed(
  () =>
    selectedYear.value != null ||
    history.value.totalFlights > 0 ||
    history.value.countries.length > 0,
)

const yearChips = computed(() => splitYearChips(history.value.availableYears))

const olderYearSelected = computed(
  () => selectedYear.value != null && yearChips.value.more.includes(selectedYear.value),
)

function selectOlderYear(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value) selectedYear.value = Number(value)
}

const chipLook = (selected: boolean) =>
  selected
    ? "border-terra-300 bg-terra-50 text-terra-700"
    : "border-sand-200 bg-white text-sand-700 hover:bg-sand-100"

// Recap years come from the server: they count Plantrip trips, which the
// flights and countries here cannot see.
const { data: recapYears } = useLazyFetch<{ years: number[] }>("/api/recap/years")
const recapYear = computed(() => {
  const years = recapYears.value?.years ?? []
  if (selectedYear.value != null)
    return years.includes(selectedYear.value) ? selectedYear.value : null
  return years[0] ?? null
})

const renewalDue = computed(() =>
  buildPassportRenewals(props.passports).some(needsRenewalAttention),
)

const route = (flight: { departureAirport: string | null; arrivalAirport: string | null }) =>
  flight.departureAirport && flight.arrivalAirport
    ? `${flight.departureAirport} → ${flight.arrivalAirport}`
    : null
</script>

<template>
  <div class="flex flex-col gap-6">
    <div
      v-if="history.availableYears.length > 1"
      role="group"
      aria-label="Year"
      class="flex flex-wrap gap-2"
    >
      <button
        type="button"
        :aria-pressed="selectedYear == null"
        class="focus-ring inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition"
        :class="chipLook(selectedYear == null)"
        @click="selectedYear = null"
      >
        All time
      </button>
      <button
        v-for="year in yearChips.chips"
        :key="year"
        type="button"
        :aria-pressed="selectedYear === year"
        class="focus-ring inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition"
        :class="chipLook(selectedYear === year)"
        @click="selectedYear = year"
      >
        {{ year }}
      </button>
      <select
        v-if="yearChips.more.length"
        aria-label="More years"
        :value="olderYearSelected ? String(selectedYear) : ''"
        class="focus-ring inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition"
        :class="chipLook(olderYearSelected)"
        @change="selectOlderYear"
      >
        <option value="" disabled>More years</option>
        <option v-for="year in yearChips.more" :key="year" :value="String(year)">
          {{ year }}
        </option>
      </select>
    </div>

    <div
      v-if="isLoading"
      role="status"
      class="passport-shell min-h-[420px] animate-pulse rounded-3xl"
    >
      <span class="sr-only">Loading your travel history</span>
    </div>

    <div
      v-else-if="noFlights && noVisited"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    >
      <p class="min-w-0 text-sm text-sand-700">Couldn't load your travel history.</p>
      <AppButton look="primary" @click="retryAll">Try again</AppButton>
    </div>

    <section
      v-else-if="!hasAnyData && !noFlights && !noVisited"
      class="passport-shell flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-3xl px-6 py-10 text-center"
    >
      <Icon name="lucide:stamp" class="passport-empty-icon h-8 w-8" />
      <h2 class="font-display text-2xl text-sand-900">No travel history yet</h2>
      <p class="max-w-md text-sm text-sand-600">
        Add a flight or mark a country you've been to, and it shows up here.
      </p>
      <div class="mt-2 flex flex-wrap justify-center gap-2">
        <AppButton look="primary" to="/flights">Add a flight</AppButton>
        <AppButton to="/travels">Mark a country</AppButton>
      </div>
    </section>

    <template v-else>
      <PassportHero
        :flights="flights ?? []"
        :visited-countries="visited ?? []"
        :year="selectedYear"
        :flights-error="noFlights"
        :visited-error="noVisited"
      />

      <section class="grid gap-4 lg:grid-cols-2">
        <div class="flex max-h-[420px] flex-col rounded-2xl border border-sand-200 bg-white p-5">
          <div class="mb-3 flex min-h-11 shrink-0 items-center justify-between gap-3">
            <h2 class="font-display text-lg text-sand-900">Countries</h2>
            <p v-if="history.countries.length" class="text-sm text-sand-600">
              {{ history.countries.length }} in total
            </p>
          </div>
          <div v-if="noVisited" role="alert" class="flex flex-col items-start gap-3">
            <p class="text-sm text-sand-700">Couldn't load your countries.</p>
            <AppButton @click="emit('retry-visited')">Try again</AppButton>
          </div>
          <ul
            v-else-if="history.countries.length"
            class="passport-scroll min-h-0 flex-1 divide-y divide-sand-100 overflow-y-auto pr-2"
          >
            <li
              v-for="country in history.countries"
              :key="country.code"
              class="flex items-center gap-3 py-2 text-sm text-sand-800"
            >
              <span class="text-lg leading-none" aria-hidden="true">{{ country.flag }}</span>
              <span>{{ country.name }}</span>
            </li>
          </ul>
          <p v-else class="text-sm text-sand-600">
            {{ selectedYear == null ? "No countries yet." : `No countries in ${selectedYear}.` }}
          </p>
        </div>

        <div class="rounded-2xl border border-sand-200 bg-white p-5">
          <div class="mb-3 flex min-h-11 items-center justify-between gap-3">
            <h2 class="font-display text-lg text-sand-900">Recent flights</h2>
            <AppButton v-if="history.recentFlights.length" look="quiet" to="/flights">
              All flights
            </AppButton>
          </div>
          <div v-if="noFlights" role="alert" class="flex flex-col items-start gap-3">
            <p class="text-sm text-sand-700">Couldn't load your flights.</p>
            <AppButton @click="refreshFlights()">Try again</AppButton>
          </div>
          <ul v-else-if="history.recentFlights.length" class="divide-y divide-sand-100">
            <li
              v-for="flight in history.recentFlights"
              :key="flight.id"
              class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm"
            >
              <span class="min-w-0 text-sand-800">
                <span class="font-medium">{{ flight.flightNumber }}</span>
                <template v-if="route(flight)"> · {{ route(flight) }}</template>
              </span>
              <NuxtTime
                :datetime="flight.flightDate + 'T00:00:00Z'"
                time-zone="UTC"
                locale="en-US"
                month="short"
                day="numeric"
                year="numeric"
                class="shrink-0 text-sand-600"
              />
            </li>
          </ul>
          <p v-else class="text-sm text-sand-600">
            {{ selectedYear == null ? "No flights yet." : `No flights in ${selectedYear}.` }}
          </p>
        </div>
      </section>
    </template>

    <NuxtLink
      v-if="recapYear != null"
      :to="`/recap/${recapYear}`"
      class="focus-ring group flex items-center justify-between gap-4 rounded-2xl border border-sand-200 bg-white p-5 transition hover:border-sand-300"
    >
      <div class="min-w-0">
        <h2 class="font-display text-xl text-sand-900">Your {{ recapYear }} in travel</h2>
        <p class="mt-0.5 text-sm text-sand-600">See your year and share it as a boarding pass.</p>
      </div>
      <Icon
        name="lucide:arrow-right"
        class="h-5 w-5 shrink-0 text-sand-600 transition group-hover:translate-x-0.5"
      />
    </NuxtLink>

    <PassportRenewalPanel
      :class="{ '-order-1': renewalDue }"
      :passports="passports"
      :failed="passportsFailed"
      @retry="emit('retry-passports')"
    />
  </div>
</template>

<style scoped>
/* Passport shell: a plain card, matching PassportHero. */
.passport-shell {
  background: var(--color-card);
  border: 1px solid var(--color-sand-200);
  box-shadow:
    0 1px 2px rgba(28, 24, 16, 0.06),
    0 2px 8px rgba(28, 24, 16, 0.05);
  color: var(--color-sand-900);
}

.dark .passport-shell {
  box-shadow: none;
}

.passport-empty-icon {
  color: var(--color-sand-500);
}

.passport-scroll {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--color-sand-500) 45%, transparent) transparent;
}

.passport-scroll::-webkit-scrollbar {
  width: 6px;
}

.passport-scroll::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--color-sand-500) 40%, transparent);
  border-radius: 999px;
}
</style>
