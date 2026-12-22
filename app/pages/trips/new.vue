<script setup lang="ts">
import { TRIP_CURRENCIES } from "#shared/utils/currency"

import { defaultTripCurrency } from "#shared/utils/countries"
import { PARTY_SIZE_MAX, PARTY_SIZE_MIN, parsePartySize } from "#shared/utils/party-size"
import { firstMissing, type NewTripProblem } from "~/utils/new-trip"

definePageMeta({ layout: "app" })
useSeoMeta({
  title: "New Trip",
  description: "Create a new AI-powered travel itinerary with verified places from Google Maps.",
})

// Default the dates to "trip starts a week from today, lasts a week" — the
// most common shape and lets users submit without manually picking dates.
function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}
const defaultStart = new Date()
defaultStart.setDate(defaultStart.getDate() + 7)
const defaultEnd = new Date(defaultStart)
defaultEnd.setDate(defaultEnd.getDate() + 6)

const countryCode = ref<string | null>(null)
const name = ref("")
const startDate = ref(toIsoDate(defaultStart))
const endDate = ref(toIsoDate(defaultEnd))
const budget = ref("")
const pace = ref("")
// Blank on purpose — an unset party size falls back to the trip's member count
// and then to the AI naming whatever it assumed, which beats prefilling "2" and
// having every traveler silently accept a number they never chose.
const partySize = ref<string | number>("")
const mustRespect = ref("")
const currencyCode = ref("USD")
const userTouchedCurrency = ref(false)
const travelStyle = ref<string[]>([])
const error = ref("")
const loading = ref(false)

// Keep endDate ≥ startDate: if the user moves startDate past endDate, snap
// endDate forward to match. The reverse (endDate < startDate via direct edit)
// is caught when the form is sent.
watch(startDate, (next) => {
  if (next && endDate.value && next > endDate.value) {
    endDate.value = next
  } else if (next && !endDate.value) {
    endDate.value = next
  }
})

// The picker list plus the country's own currency when that is one the API
// accepts but the picker does not list (CHF on a Swiss trip, say). Anything
// `defaultTripCurrency` hands back is already in `SUPPORTED_CURRENCIES`, so no
// option here can be one the server will reject.
const currencies = computed(() => {
  const set = new Map(TRIP_CURRENCIES.map((c) => [c.code, { code: c.code, label: c.label }]))
  if (currencyCode.value && !set.has(currencyCode.value)) {
    set.set(currencyCode.value, { code: currencyCode.value, label: currencyCode.value })
  }
  return [...set.values()]
})

// When the country changes, auto-update currency unless the user already
// overrode it explicitly.
watch(countryCode, (code) => {
  if (!code || userTouchedCurrency.value) return
  currencyCode.value = defaultTripCurrency(code)
})

function onCurrencyChange() {
  userTouchedCurrency.value = true
}

const travelStyleOptions = [
  "foodie",
  "culture",
  "adventure",
  "nature",
  "nightlife",
  "shopping",
  "relaxation",
  "photography",
]

function toggleStyle(style: string) {
  const idx = travelStyle.value.indexOf(style)
  if (idx >= 0) travelStyle.value.splice(idx, 1)
  else travelStyle.value.push(style)
}

const showPreferences = ref(false)
const preferencesId = useId()

const attempted = ref(false)
const problem = computed(() =>
  attempted.value
    ? firstMissing({
        countryCode: countryCode.value,
        startDate: startDate.value,
        endDate: endDate.value,
        partySize: partySize.value,
      })
    : null,
)
const errorIdFor = (field: NewTripProblem["field"]) =>
  problem.value?.field === field ? `${field}-error` : undefined

const router = useRouter()
const { $leaveCopy } = useNuxtApp()
const { confirm } = useConfirm()
const leaving = ref(false)
const unsaved = computed(
  () =>
    !leaving.value && Boolean(countryCode.value || name.value.trim() || mustRespect.value.trim()),
)
const mayLeave = () =>
  confirm({
    title: "Leave without creating this trip?",
    message: "What you filled in will be lost.",
    confirmText: "Leave",
    cancelText: "Keep editing",
  })

useBackLayer(unsaved, async () => {
  if (loading.value || !(await mayLeave())) return
  leaving.value = true
  await nextTick()
  if (router.options.history.state.back) return router.back()
  await $leaveCopy?.()
  await navigateTo("/dashboard", { replace: true })
})
onBeforeRouteLeave(() => !unsaved.value || mayLeave())

async function handleCreate() {
  if (loading.value) return
  error.value = ""
  attempted.value = true
  if (problem.value) {
    const { field } = problem.value
    if (field === "partySize") showPreferences.value = true
    await nextTick()
    document.getElementById(field)?.focus()
    return
  }
  loading.value = true

  try {
    const trip = await $fetch("/api/trips", {
      method: "POST",
      body: {
        countryCode: countryCode.value,
        name: name.value.trim() || null,
        startDate: startDate.value,
        endDate: endDate.value,
        currencyCode: currencyCode.value,
        preferences: {
          budget: budget.value || undefined,
          pace: pace.value || undefined,
          partySize: parsePartySize(partySize.value) ?? undefined,
          travelStyle: travelStyle.value.length ? travelStyle.value : undefined,
          mustRespect: mustRespect.value.trim() || undefined,
        },
      },
    })

    // Stay in the loading state on success: the button must not come back
    // while the trip page loads, or a second click creates a second trip.
    leaving.value = true
    await $leaveCopy?.()
    await navigateTo(`/trips/${trip!.id}`, { replace: true })
  } catch (e: unknown) {
    const err = e as { data?: { message?: string }; message?: string }
    error.value = humanMessage(
      err.data?.message ?? err.message,
      "Could not create the trip. Please try again.",
    )
    loading.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-lg rounded-2xl bg-white p-5 shadow-lg sm:p-8">
    <h1 class="font-display text-2xl text-sand-900">Plan a new trip</h1>

    <form class="mt-8 space-y-5" novalidate @submit.prevent="handleCreate">
      <div>
        <label for="country" class="block text-sm font-medium text-sand-700"> Destination </label>
        <div class="mt-1.5">
          <CountryCombobox
            id="country"
            v-model="countryCode"
            :error-id="errorIdFor('country')"
            placeholder="Pick a country"
          />
        </div>

        <p
          v-if="errorIdFor('country')"
          id="country-error"
          role="alert"
          class="mt-1.5 text-sm text-red-700"
        >
          {{ problem?.message }}
        </p>
      </div>

      <div class="space-y-4 sm:grid sm:grid-cols-2 sm:gap-4 sm:space-y-0">
        <div>
          <label for="startDate" class="block text-sm font-medium text-sand-700">
            Start date
          </label>
          <input
            id="startDate"
            v-model="startDate"
            type="date"
            required
            :aria-invalid="!!errorIdFor('startDate')"
            :aria-describedby="errorIdFor('startDate')"
            class="form-input"
          />
          <p
            v-if="errorIdFor('startDate')"
            id="startDate-error"
            role="alert"
            class="mt-1.5 text-sm text-red-700"
          >
            {{ problem?.message }}
          </p>
        </div>
        <div>
          <label for="endDate" class="block text-sm font-medium text-sand-700"> End date </label>
          <input
            id="endDate"
            v-model="endDate"
            type="date"
            required
            :min="startDate || undefined"
            :aria-invalid="!!errorIdFor('endDate')"
            :aria-describedby="errorIdFor('endDate')"
            class="form-input"
          />
          <p
            v-if="errorIdFor('endDate')"
            id="endDate-error"
            role="alert"
            class="mt-1.5 text-sm text-red-700"
          >
            {{ problem?.message }}
          </p>
        </div>
      </div>

      <div class="border-t border-sand-200 pt-2">
        <button
          type="button"
          class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left text-sm font-medium text-sand-800 focus-ring"
          :aria-expanded="showPreferences"
          :aria-controls="preferencesId"
          @click="showPreferences = !showPreferences"
        >
          Preferences (optional)
          <Icon
            name="lucide:chevron-down"
            class="h-4 w-4 shrink-0 text-sand-500 transition-transform"
            :class="{ 'rotate-180': showPreferences }"
          />
        </button>
        <p v-if="!showPreferences" class="text-sm text-sand-600">
          Name, must respects, budget, pace, travellers and style. You can set these later too.
        </p>
      </div>

      <div v-show="showPreferences" :id="preferencesId" class="space-y-5">
        <div>
          <label for="tripName" class="block text-sm font-medium text-sand-700">Trip name</label>
          <input
            id="tripName"
            v-model="name"
            type="text"
            maxlength="100"
            placeholder="e.g. Honeymoon 2026"
            class="form-input"
          />
        </div>

        <MustRespectField id="mustRespect" v-model="mustRespect" />

        <div class="space-y-4 sm:grid sm:grid-cols-2 sm:gap-4 sm:space-y-0">
          <div>
            <label for="budget" class="block text-sm font-medium text-sand-700"> Budget </label>
            <select id="budget" v-model="budget" class="form-input">
              <option value="">Any</option>
              <option value="budget">Budget</option>
              <option value="moderate">Moderate</option>
              <option value="luxury">Luxury</option>
            </select>
          </div>
          <div>
            <label for="pace" class="block text-sm font-medium text-sand-700"> Pace </label>
            <select id="pace" v-model="pace" class="form-input">
              <option value="">Any</option>
              <option value="relaxed">Relaxed</option>
              <option value="moderate">Moderate</option>
              <option value="packed">Packed</option>
            </select>
          </div>
        </div>

        <!-- Travellers -->
        <div>
          <label for="partySize" class="block text-sm font-medium text-sand-700">
            Travellers
          </label>
          <input
            id="partySize"
            v-model="partySize"
            type="number"
            inputmode="numeric"
            :min="PARTY_SIZE_MIN"
            :max="PARTY_SIZE_MAX"
            step="1"
            placeholder="Leave blank and we'll work it out"
            class="form-input"
            :aria-invalid="!!errorIdFor('partySize')"
            :aria-describedby="errorIdFor('partySize') ?? 'partySizeHelp'"
          />
          <p
            v-if="errorIdFor('partySize')"
            id="partySize-error"
            role="alert"
            class="mt-1.5 text-sm text-red-700"
          >
            {{ problem?.message }}
          </p>
          <p v-else id="partySizeHelp" class="mt-1.5 text-sm text-sand-600">
            Used to size costs, rooms and bookings.
          </p>
        </div>

        <!-- Currency -->
        <div>
          <label for="currency" class="block text-sm font-medium text-sand-700">Currency</label>
          <select
            id="currency"
            v-model="currencyCode"
            class="form-input"
            @change="onCurrencyChange"
          >
            <option v-for="c in currencies" :key="c.code" :value="c.code">{{ c.label }}</option>
          </select>
        </div>

        <!-- Travel style -->
        <div>
          <p id="styleLabel" class="text-sm font-medium text-sand-700">Travel style</p>
          <div role="group" aria-labelledby="styleLabel" class="mt-2 flex flex-wrap gap-2">
            <button
              v-for="style in travelStyleOptions"
              :key="style"
              type="button"
              :aria-pressed="travelStyle.includes(style)"
              class="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-medium capitalize transition focus-ring"
              :class="
                travelStyle.includes(style)
                  ? 'border-terra-400 bg-terra-50 text-terra-700'
                  : 'border-sand-200 bg-white text-sand-700 hover:border-sand-300'
              "
              @click="toggleStyle(style)"
            >
              {{ style }}
            </button>
          </div>
        </div>
      </div>

      <p v-if="error" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ error }}
      </p>

      <AppButton look="primary" :loading="loading" loading-text="Creating trip" block type="submit">
        Create trip
      </AppButton>
    </form>
  </div>
</template>

<style scoped>
.form-input {
  display: block;
  width: 100%;
  margin-top: 0.375rem;
  padding: 0.625rem 0.875rem;
  border: 1px solid var(--color-sand-300);
  border-radius: 0.75rem;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--color-sand-900);
  background-color: var(--color-sand-50);
  appearance: none;
  -webkit-appearance: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.form-input:focus {
  border-color: var(--color-terra-400);
  box-shadow: 0 0 0 3px rgba(195, 72, 0, 0.15);
  outline: none;
}

.form-input[aria-invalid="true"] {
  border-color: var(--color-red-600);
}

/* Select arrow */
select.form-input {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2380868b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.75rem center;
  background-size: 1rem;
  padding-right: 2.5rem;
}

input[type="date"].form-input::-webkit-datetime-edit {
  width: 100%;
}

input[type="date"].form-input::-webkit-calendar-picker-indicator {
  margin-left: auto;
}
</style>
