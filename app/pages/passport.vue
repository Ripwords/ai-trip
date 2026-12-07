<script setup lang="ts">
import { buildPassportHistory, splitYearChips } from "#shared/utils/passport-history"
import type { PassportFlight, PassportVisitedCountry } from "#shared/utils/passport-history"
import type { RenewalPassport } from "../utils/passport-renewal"

definePageMeta({ layout: "app" })
useSeoMeta({
  title: "Travel history",
  description: "Your flights, distance, and country history in one place.",
})

const {
  data: flightsData,
  status: flightsStatus,
  error: flightsError,
} = useLazyFetch<PassportFlight[]>("/api/flights")

const {
  data: visitedData,
  status: visitedStatus,
  error: visitedError,
} = useLazyFetch<PassportVisitedCountry[]>("/api/visited-countries")

// Summary endpoint on purpose — this page only displays, so it never needs the
// decrypted passport number that /api/user/passports returns.
const { data: passportDocuments, status: passportDocumentsStatus } = useLazyFetch<
  RenewalPassport[]
>("/api/user/passports/summary")

const selectedYear = ref<number | null>(null)

const passport = computed(() =>
  buildPassportHistory({
    flights: flightsData.value ?? [],
    visitedCountries: visitedData.value ?? [],
    year: selectedYear.value,
    recentFlightLimit: 4,
  }),
)

const isLoading = computed(
  () => flightsStatus.value === "pending" || visitedStatus.value === "pending",
)

const hasAnyData = computed(
  () => passport.value.totalFlights > 0 || passport.value.countries.length > 0,
)

const yearChips = computed(() => splitYearChips(passport.value.availableYears))

const olderYearSelected = computed(
  () => selectedYear.value != null && yearChips.value.more.includes(selectedYear.value),
)

function selectOlderYear(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value) selectedYear.value = Number(value)
}

// Recap years come from the server: they count Plantrip trips, which this
// page's flight and country data cannot see.
const { data: recapYears } = useLazyFetch<{ years: number[] }>("/api/recap/years")
const recapYear = computed(() => {
  const years = recapYears.value?.years ?? []
  if (selectedYear.value != null)
    return years.includes(selectedYear.value) ? selectedYear.value : null
  return years[0] ?? null
})

const periodLabel = computed(() =>
  selectedYear.value == null ? "All time" : String(selectedYear.value),
)
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="font-display text-3xl text-sand-900 sm:text-4xl">Travel history</h1>
        <p class="mt-1 text-sm text-sand-600">{{ periodLabel }}</p>
      </div>

      <div v-if="passport.availableYears.length > 1" class="flex flex-wrap gap-1.5">
        <button
          type="button"
          :aria-pressed="selectedYear == null"
          class="focus-ring inline-flex min-h-11 items-center rounded-full border border-sand-200 px-4 text-xs font-semibold transition active:scale-95"
          :class="
            selectedYear == null
              ? 'bg-sand-900 text-sand-50'
              : 'bg-white/70 text-sand-700 hover:bg-sand-100'
          "
          @click="selectedYear = null"
        >
          All time
        </button>
        <button
          v-for="year in yearChips.chips"
          :key="year"
          type="button"
          :aria-pressed="selectedYear === year"
          class="focus-ring inline-flex min-h-11 items-center rounded-full border border-sand-200 px-4 text-xs font-semibold transition active:scale-95"
          :class="
            selectedYear === year
              ? 'bg-sand-900 text-sand-50'
              : 'bg-white/70 text-sand-700 hover:bg-sand-100'
          "
          @click="selectedYear = year"
        >
          {{ year }}
        </button>
        <select
          v-if="yearChips.more.length"
          aria-label="More years"
          :value="olderYearSelected ? String(selectedYear) : ''"
          class="focus-ring inline-flex min-h-11 items-center rounded-full border border-sand-200 px-4 text-xs font-semibold transition"
          :class="olderYearSelected ? 'bg-sand-900 text-sand-50' : 'bg-white/70 text-sand-700'"
          @change="selectOlderYear"
        >
          <option value="" disabled>More years</option>
          <option v-for="year in yearChips.more" :key="year" :value="String(year)">
            {{ year }}
          </option>
        </select>
      </div>
    </header>

    <NuxtLink
      v-if="recapYear != null"
      :to="`/recap/${recapYear}`"
      class="group flex items-center justify-between gap-4 rounded-2xl border border-sand-200 bg-white p-5 transition hover:border-terra-300 focus-ring"
    >
      <div class="min-w-0">
        <p class="text-sm font-semibold tracking-[0.2em] text-terra-600">YEAR IN TRAVEL</p>
        <p class="mt-1 font-display text-xl text-sand-900">Your {{ recapYear }} in travel</p>
        <p class="mt-0.5 text-sm text-sand-600">See your year and share it as a boarding pass.</p>
      </div>
      <Icon
        name="lucide:arrow-right"
        class="h-5 w-5 shrink-0 text-sand-600 transition group-hover:translate-x-0.5"
      />
    </NuxtLink>

    <PassportRenewalPanel
      :passports="passportDocuments"
      :loading="passportDocumentsStatus === 'pending'"
    />

    <div
      v-if="isLoading && !hasAnyData"
      class="passport-shell min-h-[420px] animate-pulse rounded-3xl"
      aria-hidden="true"
    />

    <section
      v-else-if="!hasAnyData"
      class="passport-shell flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-3xl px-6 py-10 text-center"
    >
      <Icon name="lucide:stamp" class="passport-empty-icon h-8 w-8" />
      <h2 class="font-display text-2xl text-sand-900">No travel history yet</h2>
      <p class="max-w-md text-sm text-sand-600">
        Add flights or mark countries to start building your travel history.
      </p>
      <div class="mt-2 flex flex-wrap justify-center gap-2">
        <NuxtLink
          to="/flights"
          class="inline-flex min-h-11 items-center rounded-full bg-cta px-4 text-xs font-semibold text-white transition hover:bg-cta-hover"
        >
          Add flights
        </NuxtLink>
        <NuxtLink
          to="/explore"
          class="passport-empty-outline inline-flex min-h-11 items-center rounded-full border px-4 text-xs font-semibold transition"
        >
          Mark countries
        </NuxtLink>
      </div>
    </section>

    <PassportHero
      v-else
      :flights="flightsData ?? []"
      :visited-countries="visitedData ?? []"
      :year="selectedYear"
      :flights-error="!!flightsError"
      :visited-error="!!visitedError"
    />

    <section v-if="hasAnyData" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div class="flex max-h-[420px] flex-col rounded-2xl border border-sand-200 bg-white/70 p-5">
        <div class="mb-3 flex shrink-0 items-baseline justify-between">
          <h2 class="font-display text-lg text-sand-900">Country history</h2>
          <p class="text-xs text-sand-500">{{ passport.countries.length }} total</p>
        </div>
        <ul
          v-if="passport.countries.length"
          class="passport-scroll min-h-0 flex-1 divide-y divide-sand-100 overflow-y-auto pr-2"
        >
          <li
            v-for="country in passport.countries"
            :key="country.code"
            class="flex items-center gap-3 py-2 text-sm text-sand-800"
          >
            <span class="text-lg leading-none" aria-hidden="true">{{ country.flag }}</span>
            <span>{{ country.name }}</span>
          </li>
        </ul>
        <p v-else class="text-sm text-sand-500">No countries yet.</p>
      </div>

      <div class="rounded-2xl border border-sand-200 bg-white/70 p-5">
        <div class="mb-3 flex items-baseline justify-between">
          <h2 class="font-display text-lg text-sand-900">Recent flights</h2>
          <NuxtLink to="/flights" class="text-xs font-semibold text-terra-600 hover:text-terra-700">
            View all
          </NuxtLink>
        </div>
        <ul v-if="passport.recentFlights.length" class="divide-y divide-sand-100">
          <li
            v-for="flight in passport.recentFlights"
            :key="flight.id"
            class="flex items-center justify-between gap-3 py-2 text-sm"
          >
            <span class="flex min-w-0 items-center gap-3">
              <span class="font-mono text-xs text-sand-500">{{ flight.flightNumber }}</span>
              <span class="truncate text-sand-800">
                {{ flight.departureAirport ?? "???" }} → {{ flight.arrivalAirport ?? "???" }}
              </span>
            </span>
            <NuxtTime
              :datetime="flight.flightDate + 'T00:00:00Z'"
              time-zone="UTC"
              locale="en-US"
              month="short"
              day="numeric"
              year="numeric"
              class="shrink-0 text-xs text-sand-500"
            />
          </li>
        </ul>
        <p v-else class="text-sm text-sand-500">No flights in this period.</p>
      </div>
    </section>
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

.passport-empty-outline {
  border-color: color-mix(in srgb, var(--color-sand-700) 35%, transparent);
  color: var(--color-sand-900);
}

.passport-empty-outline:hover {
  background: color-mix(in srgb, var(--color-sand-900) 6%, transparent);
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
