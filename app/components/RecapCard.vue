<script setup lang="ts">
import { countryFlag } from "#shared/utils/countries"
import type { YearRecap } from "#shared/utils/recap"

const props = defineProps<{ recap: YearRecap; headline: string }>()

const n = (value: number) => value.toLocaleString("en-US")

const stats = computed(() =>
  [
    {
      label: props.recap.countries.length === 1 ? "Country" : "Countries",
      value: props.recap.countries.length,
    },
    { label: props.recap.trips === 1 ? "Trip" : "Trips", value: props.recap.trips },
    { label: props.recap.flights === 1 ? "Flight" : "Flights", value: props.recap.flights },
    { label: "Km flown", value: props.recap.distanceKm },
    { label: props.recap.daysAway === 1 ? "Day away" : "Days away", value: props.recap.daysAway },
  ].filter((s) => s.value > 0),
)
</script>

<template>
  <article
    class="overflow-hidden rounded-3xl border border-sand-200 bg-white"
    :aria-label="headline"
  >
    <div class="p-6 sm:p-8">
      <p class="text-sm font-semibold tracking-[0.2em] text-terra-600">PLANTRIP · BOARDING PASS</p>
      <h1 class="mt-2 font-display text-3xl text-balance text-sand-900 sm:text-4xl">
        {{ headline }}
      </h1>

      <dl class="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        <div v-for="s in stats" :key="s.label">
          <dt class="text-sm tracking-wide text-sand-600 uppercase">{{ s.label }}</dt>
          <dd class="font-display text-4xl text-sand-900 tabular-nums">{{ n(s.value) }}</dd>
        </div>
      </dl>

      <ul v-if="recap.countries.length" class="mt-6 flex flex-wrap gap-2" aria-label="Countries">
        <li
          v-for="c in recap.countries"
          :key="c.code"
          class="flex min-h-9 items-center gap-1.5 rounded-full border border-sand-200 px-3 text-sm text-sand-700"
        >
          <span aria-hidden="true">{{ countryFlag(c.code) }}</span>
          {{ c.name }}
        </li>
      </ul>
    </div>

    <div
      class="relative flex flex-wrap items-end justify-between gap-4 border-t-2 border-dashed border-sand-200 p-6 sm:px-8"
    >
      <span class="absolute -top-3 -left-3 h-6 w-6 rounded-full bg-sand-50" aria-hidden="true" />
      <span class="absolute -top-3 -right-3 h-6 w-6 rounded-full bg-sand-50" aria-hidden="true" />
      <div class="flex flex-wrap gap-x-8 gap-y-3">
        <div v-if="recap.earthLaps != null">
          <p class="text-sm tracking-wide text-sand-600 uppercase">Around the Earth</p>
          <p class="font-display text-2xl text-sand-900">{{ recap.earthLaps }}×</p>
        </div>
        <div v-if="recap.longestFlightKm != null">
          <p class="text-sm tracking-wide text-sand-600 uppercase">Longest flight</p>
          <p class="font-display text-2xl text-sand-900">{{ n(recap.longestFlightKm) }} km</p>
        </div>
      </div>
      <p class="font-display text-5xl text-terra-600 tabular-nums">{{ recap.year }}</p>
    </div>
  </article>
</template>
