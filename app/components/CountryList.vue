<script setup lang="ts">
import type { CountryVisit } from "../utils/country-list"
import type { VisaRule } from "../utils/visa-answer"
import { countries, countryFlag, type CountryInfo } from "#shared/utils/countries"

const props = defineProps<{
  visits: ReadonlyMap<string, CountryVisit>
  visas: Readonly<Record<string, VisaRule>>
  loading?: boolean
}>()

const emit = defineEmits<{ select: [country: CountryInfo] }>()

const MARKS: Readonly<Record<CountryVisit, { label: string; look: string }>> = {
  visited: { label: "Visited", look: "bg-terra-50 text-terra-700" },
  layover: { label: "Layover", look: "bg-amber-50 text-amber-700" },
  want_to_visit: { label: "Want to go", look: "bg-ocean-50 text-ocean-700" },
}

const query = ref("")
const searchRef = ref<HTMLInputElement | null>(null)
const rows = computed(() => countryRows(countries, props.visits, props.visas, query.value))

function clear() {
  query.value = ""
  searchRef.value?.focus()
}
</script>

<template>
  <section
    aria-label="Countries"
    class="flex min-h-0 flex-col rounded-2xl border border-sand-200 bg-white"
  >
    <div class="border-b border-sand-200 p-3">
      <input
        ref="searchRef"
        v-model="query"
        type="search"
        enterkeyhint="search"
        aria-label="Find a country"
        placeholder="Find a country"
        autocomplete="off"
        class="focus-ring min-h-11 w-full rounded-xl border border-sand-200 bg-sand-50 px-4 text-base text-sand-900 placeholder-sand-500"
      />
    </div>

    <div v-if="loading" role="status" class="space-y-2 p-3">
      <span class="sr-only">Loading countries</span>
      <div v-for="n in 8" :key="n" class="h-12 animate-pulse rounded-xl bg-sand-100" />
    </div>

    <div v-else-if="!rows.length" class="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <p class="text-sm text-sand-700">No country matches "{{ query.trim() }}".</p>
      <AppButton look="quiet" @click="clear">Clear search</AppButton>
    </div>

    <ul v-else class="min-h-0 flex-1 overflow-y-auto p-1.5">
      <li v-for="row in rows" :key="row.country.alpha2">
        <button
          type="button"
          :data-cid="row.country.numeric"
          class="focus-ring flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-sand-100"
          @click="emit('select', row.country)"
        >
          <span class="text-xl leading-none" aria-hidden="true">
            {{ countryFlag(row.country.alpha2) }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium text-sand-900">{{ row.country.name }}</span>
            <span v-if="visaShort(row.visa)" class="block text-sm text-sand-600">
              {{ visaShort(row.visa) }}
            </span>
          </span>
          <span
            v-if="row.visitType"
            class="shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium"
            :class="MARKS[row.visitType].look"
          >
            {{ MARKS[row.visitType].label }}
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
