<script setup lang="ts">
import { MAX_WEATHER_AREAS, weatherLocations, weatherText } from "~/utils/trip-weather"
import { holidayLines, type TripDayNote } from "#shared/utils/day-notes"
import type { DayWeather } from "#shared/utils/weather"
import { placeStyle } from "~/utils/place-colors"
import type { TripExpenseSummary } from "#shared/utils/expense-summary"

interface TripActivity {
  id: string
  name: string
  type: string
  lat: number | null
  lng: number | null
  address: string | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  costEstimate: string | null
  sortOrder: number
  placeId?: string | null
}

interface TripDay {
  id: string
  dayNumber: number
  date: string
  notes: string | null
  accommodationName: string | null
  accommodationAddress: string | null
  accommodationLat: number | null
  accommodationLng: number | null
  activities: TripActivity[]
}

interface TripData {
  destination: string
  countryCode: string | null
  startDate: string
  endDate: string
  status: string
  budget: string | null
  currencyCode: string
  preferences: Record<string, unknown> | null
}

interface AirportMarker {
  code: string
  name: string | null
  lat: number
  lng: number
  variant: "arrival" | "departure"
}

const props = defineProps<{
  trip: TripData
  tripId?: string
  sortedDays: TripDay[]
  /**
   * The one server-computed cost picture (#38). This component used to sum
   * `expensesList` itself and disagree with both the tracker and TripStats.
   * Null until the lazy fetch lands.
   */
  summary: TripExpenseSummary | null
  currencyCode: string
  airports?: AirportMarker[]
  dayNotes?: TripDayNote[]
  /** Viewers read; refreshing prices is editor-only on the server. */
  readonly?: boolean
}>()

const emit = defineEmits<{
  "navigate-to-day": [dayId: string]
  refreshed: []
}>()

const expandedTypes = ref<Set<string>>(new Set())
const sidebarOpen = ref(true)
const selectedDayId = ref<string | null>(null)

function toggleDaySelection(dayId: string) {
  selectedDayId.value = selectedDayId.value === dayId ? null : dayId
}

const locations = computed(() => weatherLocations(props.sortedDays))
const { data: weatherData } = useAsyncData(
  () => `trip-weather-${props.tripId}-${JSON.stringify(locations.value)}`,
  async () => {
    const results = await Promise.all(
      locations.value.requests.map(({ lat, lng, dates }) =>
        $fetch<DayWeather[]>("/api/weather", {
          query: { lat, lng, dates: dates.join(","), tripId: props.tripId },
          retry: 0,
        }).catch(() => []),
      ),
    )
    return results.flat()
  },
  { lazy: true, server: false },
)

const weatherByDate = computed(
  () => new Map(weatherData.value?.map((day) => [day.date, weatherText(day)])),
)

const holidaysByDay = computed(
  () => new Map(props.dayNotes?.map((note) => [note.dayId, holidayLines(note)])),
)

// Accommodation grouping
interface AccommodationGroup {
  name: string
  address: string | null
  dayNumbers: number[]
}

const accommodationGroups = computed(() => {
  const groups: AccommodationGroup[] = []
  let current: AccommodationGroup | null = null
  for (const day of props.sortedDays) {
    if (!day.accommodationName) {
      current = null
      continue
    }
    if (current && current.name === day.accommodationName) {
      current.dayNumbers.push(day.dayNumber)
    } else {
      current = {
        name: day.accommodationName,
        address: day.accommodationAddress,
        dayNumbers: [day.dayNumber],
      }
      groups.push(current)
    }
  }
  return groups
})

// Activities grouped by type
const activitiesByType = computed(() => {
  const groups: Record<string, TripActivity[]> = {}
  for (const day of props.sortedDays) {
    for (const a of day.activities) {
      const type = a.type || "other"
      if (!groups[type]) groups[type] = []
      groups[type].push(a)
    }
  }
  return groups
})

// Expenses by category — computed server-side now, in one place, from the
// trip-currency projection rather than whatever currency each row was paid in.
const expensesByCategory = computed(() => props.summary?.byCategory ?? [])
const totalExpenses = computed(() => props.summary?.total ?? 0)

function toggleType(type: string) {
  if (expandedTypes.value.has(type)) {
    expandedTypes.value.delete(type)
  } else {
    expandedTypes.value.add(type)
  }
}

// "What's Next"
const isOngoing = computed(() => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const start = new Date(props.trip.startDate + "T00:00:00")
  const end = new Date(props.trip.endDate + "T00:00:00")
  return start <= today && today <= end
})

interface UpcomingActivity {
  activity: TripActivity
  dayId: string
  dayNumber: number
}

const upcomingActivities = computed<UpcomingActivity[]>(() => {
  if (!isOngoing.value) return []
  const now = new Date()
  // Local day, the same clock `currentTime` and `isOngoing` read.
  const todayStr = todayCalendarDate(now)
  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
  const results: UpcomingActivity[] = []
  for (const day of props.sortedDays) {
    if (day.date < todayStr) continue
    for (const activity of day.activities) {
      if (day.date === todayStr) {
        if (!activity.suggestedTime || activity.suggestedTime <= currentTime) continue
      }
      results.push({ activity, dayId: day.id, dayNumber: day.dayNumber })
      if (results.length >= 4) return results
    }
  }
  return results
})

// Stats
const totalActivities = computed(() =>
  props.sortedDays.reduce((sum, d) => sum + d.activities.length, 0),
)

// What the itinerary *estimates*, which is not the same thing as what the trip
// has cost — displaying one as the other is how the three totals diverged.
const totalEstCost = computed(() => props.summary?.plannedTotal ?? 0)

const budgetNum = computed(() => props.summary?.budget ?? null)
const budgetPercent = computed(() => Math.min(props.summary?.budgetPercent ?? 0, 100))

const { format: formatCurrencyRaw } = useCurrencyFormat(() => props.currencyCode)

function formatCurrency(amount: number): string {
  return formatCurrencyRaw(amount, { compact: true })
}

// "Refresh from Google Maps" — backfills costEstimate for any activity
// on the trip that has a placeId but no cost yet. Hidden until there's
// at least one such activity.
const hasPlaceIdActivities = computed(() =>
  props.sortedDays.some((d) => d.activities.some((a) => !!a.placeId)),
)
const { refreshing, refreshPrices } = useRefreshPrices(
  () => props.tripId,
  () => emit("refreshed"),
)

function formatDayRange(dayNumbers: number[]): string {
  if (dayNumbers.length === 1) return `Day ${dayNumbers[0]}`
  return `Days ${dayNumbers[0]} to ${dayNumbers[dayNumbers.length - 1]}`
}
</script>

<template>
  <div class="relative">
    <!-- Mobile: stacked map -->
    <div class="h-[65dvh] overflow-hidden rounded-2xl shadow-lg lg:hidden">
      <ClientOnly>
        <TripOverviewMap
          :days="sortedDays"
          :selected-day-id="selectedDayId"
          :airports="airports"
          :country-code="trip.countryCode"
        />
      </ClientOnly>
    </div>

    <!-- Desktop: map + sidebar in a clipped container -->
    <div
      class="hidden lg:relative lg:mx-auto lg:block lg:h-[calc(100dvh-220px)] lg:overflow-hidden lg:rounded-2xl lg:shadow-lg"
    >
      <!-- Map fills entire container -->
      <div class="absolute inset-0">
        <ClientOnly>
          <TripOverviewMap
            :days="sortedDays"
            :selected-day-id="selectedDayId"
            :airports="airports"
            :country-code="trip.countryCode"
          />
        </ClientOnly>
      </div>

      <!-- Sidebar toggle -->
      <button
        type="button"
        class="ov-toggle focus-ring absolute top-3 z-30 flex items-center justify-center rounded-xl shadow-lg transition-all duration-300 hover:scale-105"
        :class="sidebarOpen ? 'left-[356px]' : 'left-3'"
        :aria-label="sidebarOpen ? 'Hide trip details' : 'Show trip details'"
        :aria-expanded="sidebarOpen"
        @click="sidebarOpen = !sidebarOpen"
      >
        <Icon
          :name="sidebarOpen ? 'lucide:panel-left-close' : 'lucide:panel-left-open'"
          class="h-4 w-4"
        />
      </button>

      <!-- Sidebar panel -->
      <div
        class="ov-sidebar-scroll absolute inset-y-0 left-0 z-20 w-[350px] overflow-y-auto p-2 transition-transform duration-300 ease-out"
        :class="sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
        :inert="!sidebarOpen"
      >
        <div class="space-y-2.5">
          <!-- Hero stats card -->
          <div class="ov-card p-5">
            <div class="grid grid-cols-3 gap-3 text-center">
              <div>
                <p class="text-2xl font-display leading-none">{{ sortedDays.length }}</p>
                <p class="mt-1 text-sm text-sand-600">Days</p>
              </div>
              <div>
                <p class="text-2xl font-display leading-none">{{ totalActivities }}</p>
                <p class="mt-1 text-sm text-sand-600">Activities</p>
              </div>
              <div>
                <p class="text-2xl font-display leading-none">{{ formatCurrency(totalEstCost) }}</p>
                <p class="mt-1 text-sm text-sand-600">Est. cost</p>
              </div>
            </div>
            <AppButton
              v-if="!readonly && tripId && hasPlaceIdActivities"
              look="quiet"
              class="mt-2"
              icon="lucide:refresh-cw"
              :loading="refreshing"
              loading-text="Refreshing…"
              block
              @click="refreshPrices"
            >
              Refresh prices from Google Maps
            </AppButton>
            <div v-if="budgetNum" class="mt-4">
              <div class="flex items-center justify-between text-sm text-sand-600">
                <span>{{ formatCurrency(totalExpenses) }} spent</span>
                <span>{{ formatCurrency(budgetNum) }} budget</span>
              </div>
              <div class="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-current/15">
                <div
                  class="h-full rounded-full transition-all duration-500"
                  :class="budgetPercent >= 90 ? 'bg-red-600' : 'bg-forest-600'"
                  :style="{ width: `${budgetPercent}%` }"
                />
              </div>
            </div>
          </div>

          <!-- What's Next -->
          <div v-if="upcomingActivities.length > 0" class="ov-card p-4">
            <h3 class="flex items-center gap-1.5 text-sm font-semibold text-sand-900">
              <Icon name="lucide:zap" class="h-4 w-4 text-amber-600" />
              Up next
            </h3>
            <div class="mt-2.5 space-y-1">
              <button
                v-for="item in upcomingActivities"
                :key="item.activity.id"
                type="button"
                class="focus-ring flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-sand-50"
                @click="emit('navigate-to-day', item.dayId)"
              >
                <span
                  v-if="item.activity.suggestedTime"
                  class="shrink-0 text-sm font-semibold tabular-nums text-sand-700"
                >
                  {{ formatTime12h(item.activity.suggestedTime) }}
                </span>
                <span class="min-w-0 truncate text-sm text-sand-800">{{ item.activity.name }}</span>
                <span class="ml-auto shrink-0 text-sm text-sand-500">Day {{ item.dayNumber }}</span>
              </button>
            </div>
          </div>

          <!-- Day Timeline -->
          <div class="ov-card p-3">
            <div class="flex items-center justify-between px-1 pb-2">
              <h3 class="text-sm font-semibold text-sand-900">Itinerary</h3>
            </div>
            <div class="space-y-px">
              <button
                v-for="day in sortedDays"
                :key="day.id"
                type="button"
                :aria-pressed="selectedDayId === day.id"
                class="ov-day-row focus-ring group flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition"
                :class="{ 'ov-day-row-active': selectedDayId === day.id }"
                @click="toggleDaySelection(day.id)"
              >
                <span
                  class="ov-day-num flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-semibold tabular-nums transition"
                  :class="{ 'ov-day-num-active': selectedDayId === day.id }"
                >
                  {{ day.dayNumber }}
                </span>
                <div class="min-w-0 flex-1">
                  <span class="ov-day-date text-sm font-medium"
                    ><NuxtTime
                      :datetime="day.date + 'T00:00:00Z'"
                      time-zone="UTC"
                      locale="en-US"
                      weekday="short"
                      month="short"
                      day="numeric"
                  /></span>
                  <span v-if="day.activities.length > 0" class="ml-1.5 text-sm text-sand-600">
                    {{ day.activities.length }} {{ day.activities.length === 1 ? "stop" : "stops" }}
                  </span>
                  <div v-if="day.accommodationName" class="truncate text-sm text-sand-600">
                    {{ day.accommodationName }}
                  </div>
                  <div v-else-if="!day.activities.length" class="text-sm text-sand-600">
                    Nothing planned
                  </div>
                  <div
                    v-for="holiday in holidaysByDay.get(day.id)"
                    :key="holiday"
                    class="text-balance text-sm text-sand-700"
                  >
                    {{ holiday }}
                  </div>
                  <div
                    v-if="weatherByDate.has(day.date)"
                    class="text-balance text-sm text-sand-700"
                  >
                    {{ weatherByDate.get(day.date) }}
                  </div>
                </div>
              </button>
            </div>
            <p v-if="locations.capped" class="mt-2 px-1 text-sm text-sand-600">
              Weather covers the first {{ MAX_WEATHER_AREAS }} areas.
            </p>
            <a
              v-if="weatherByDate.size"
              href="https://open-meteo.com/"
              target="_blank"
              rel="noopener noreferrer"
              class="focus-ring mt-2 block px-1 text-sm text-sand-600 underline underline-offset-2"
            >
              Weather data by Open-Meteo
            </a>
          </div>

          <!-- Accommodations -->
          <div v-if="accommodationGroups.length > 0" class="ov-card p-4">
            <h3 class="text-sm font-semibold text-sand-900">Stays</h3>
            <div class="mt-2.5 space-y-1.5">
              <div
                v-for="group in accommodationGroups"
                :key="group.name + group.dayNumbers[0]"
                class="flex items-center gap-2.5 rounded-lg px-2.5 py-2"
              >
                <span
                  class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-600"
                >
                  <Icon name="lucide:bed-double" class="h-3.5 w-3.5" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-medium text-sand-800 truncate">{{ group.name }}</p>
                  <p class="text-sm text-sand-500">{{ formatDayRange(group.dayNumbers) }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Activities by Type -->
          <div v-if="Object.keys(activitiesByType).length > 0" class="ov-card p-4">
            <h3 class="text-sm font-semibold text-sand-900">Places</h3>
            <div class="mt-2.5 space-y-0.5">
              <div v-for="(activities, type) in activitiesByType" :key="type">
                <button
                  type="button"
                  class="focus-ring flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-sand-50"
                  :aria-expanded="expandedTypes.has(type as string)"
                  @click="toggleType(type as string)"
                >
                  <span
                    class="h-2 w-2 shrink-0 rounded-full"
                    :class="placeStyle(type as string).dot"
                  />
                  <span class="flex-1 text-sm text-sand-700">{{ formatType(type as string) }}</span>
                  <span class="text-sm tabular-nums text-sand-600">{{ activities.length }}</span>
                  <Icon
                    name="lucide:chevron-down"
                    class="h-3 w-3 text-sand-500 transition-transform"
                    :class="{ '-rotate-180': expandedTypes.has(type as string) }"
                  />
                </button>
                <div
                  v-if="expandedTypes.has(type as string)"
                  class="ml-5 border-l border-sand-100 pl-3 pb-1"
                >
                  <div
                    v-for="activity in activities"
                    :key="activity.id"
                    class="flex items-center justify-between py-1.5"
                  >
                    <span class="text-sm text-sand-600 truncate">{{ activity.name }}</span>
                    <span
                      v-if="activity.costEstimate"
                      class="shrink-0 text-sm tabular-nums text-sand-500"
                    >
                      {{ formatCurrency(parseFloat(activity.costEstimate)) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Expenses -->
          <div v-if="expensesByCategory.length > 0" class="ov-card p-4">
            <h3 class="text-sm font-semibold text-sand-900">Spending</h3>
            <div class="mt-2.5 space-y-2">
              <div
                v-for="row in expensesByCategory"
                :key="row.category"
                class="flex items-center justify-between"
              >
                <span class="text-sm text-sand-600">{{ formatType(row.category) }}</span>
                <span class="text-sm font-semibold tabular-nums text-sand-800">{{
                  formatCurrency(row.amount)
                }}</span>
              </div>
              <div class="flex items-center justify-between border-t border-sand-100 pt-2">
                <span class="text-sm font-semibold text-sand-700">Total</span>
                <span class="text-sm font-display text-sand-900">{{
                  formatCurrency(totalExpenses)
                }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Mobile: sidebar content stacked below map -->
    <div class="mt-5 space-y-3 lg:hidden">
      <!-- Day Timeline first on mobile -->
      <div class="ov-card p-3">
        <div class="flex items-center justify-between px-1 pb-2">
          <h3 class="text-sm font-semibold text-sand-900">Itinerary</h3>
          <AppButton v-if="selectedDayId" look="quiet" class="-my-2" @click="selectedDayId = null">
            Show all days
          </AppButton>
        </div>
        <div class="space-y-px">
          <button
            v-for="day in sortedDays"
            :key="day.id"
            type="button"
            :aria-pressed="selectedDayId === day.id"
            class="ov-day-row focus-ring group flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition"
            :class="{ 'ov-day-row-active': selectedDayId === day.id }"
            @click="toggleDaySelection(day.id)"
          >
            <span
              class="ov-day-num flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-semibold tabular-nums transition"
              :class="{ 'ov-day-num-active': selectedDayId === day.id }"
            >
              {{ day.dayNumber }}
            </span>
            <div class="min-w-0 flex-1">
              <span class="ov-day-date text-sm font-medium"
                ><NuxtTime
                  :datetime="day.date + 'T00:00:00Z'"
                  time-zone="UTC"
                  locale="en-US"
                  weekday="short"
                  month="short"
                  day="numeric"
              /></span>
              <span v-if="day.activities.length > 0" class="ml-1.5 text-sm text-sand-600">
                {{ day.activities.length }} {{ day.activities.length === 1 ? "stop" : "stops" }}
              </span>
              <div v-if="day.accommodationName" class="truncate text-sm text-sand-600">
                {{ day.accommodationName }}
              </div>
              <div v-else-if="!day.activities.length" class="text-sm text-sand-600">
                Nothing planned
              </div>
              <div
                v-for="holiday in holidaysByDay.get(day.id)"
                :key="holiday"
                class="text-balance text-sm text-sand-700"
              >
                {{ holiday }}
              </div>
              <div v-if="weatherByDate.has(day.date)" class="text-balance text-sm text-sand-700">
                {{ weatherByDate.get(day.date) }}
              </div>
            </div>
          </button>
        </div>
        <p v-if="locations.capped" class="mt-2 px-1 text-sm text-sand-600">
          Weather covers the first {{ MAX_WEATHER_AREAS }} areas.
        </p>
        <a
          v-if="weatherByDate.size"
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener noreferrer"
          class="focus-ring mt-2 block px-1 text-sm text-sand-600 underline underline-offset-2"
        >
          Weather data by Open-Meteo
        </a>
      </div>

      <!-- Accommodations -->
      <div v-if="accommodationGroups.length > 0" class="ov-card p-4">
        <h3 class="text-sm font-semibold text-sand-900">Stays</h3>
        <div class="mt-2.5 space-y-1.5">
          <div
            v-for="group in accommodationGroups"
            :key="group.name + group.dayNumbers[0]"
            class="flex items-center gap-2.5 rounded-lg px-2.5 py-2"
          >
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-600"
            >
              <Icon name="lucide:bed-double" class="h-3.5 w-3.5" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-sand-800 truncate">{{ group.name }}</p>
              <p class="text-sm text-sand-700">{{ formatDayRange(group.dayNumbers) }}</p>
            </div>
          </div>
        </div>
      </div>

      <!-- Trip Summary -->
      <TripStats
        :days="sortedDays"
        :currency-code="currencyCode"
        :summary="summary"
        :trip-id="tripId"
        :readonly="readonly"
        @refreshed="emit('refreshed')"
      />
    </div>
  </div>
</template>

<style>
/* Use unscoped styles with unique class names to avoid Vue scoped specificity issues */

/* Scrollbar */
.ov-sidebar-scroll {
  scrollbar-width: none !important;
  -ms-overflow-style: none !important;
}
.ov-sidebar-scroll::-webkit-scrollbar {
  display: none !important;
}

/* Colours come from the theme ramps, which the .dark block in tailwind.css
   swaps, so most rules need no dark twin. */
.ov-card {
  border-radius: 14px;
  border: 1px solid var(--color-sand-200);
  background: var(--color-card);
}

.ov-toggle {
  width: 44px;
  height: 44px;
  background: var(--color-card);
  color: var(--color-sand-700);
  border: 1px solid var(--color-sand-200);
}
.ov-toggle:hover {
  color: var(--color-sand-900);
}

/* Day rows */
.ov-day-num {
  background: var(--color-sand-100);
  color: var(--color-sand-700);
}
.ov-day-num-active {
  background: var(--color-terra-100);
  color: var(--color-terra-700);
}
.ov-day-date {
  color: var(--color-sand-900);
}
.ov-day-row:hover {
  background: var(--color-sand-100);
}
.ov-day-row-active,
.ov-day-row-active:hover {
  background: color-mix(in srgb, var(--color-terra-600) 12%, transparent);
}

/* Opaque cards over the map, as Google Maps does: glass picked up the water's blue */
@media (min-width: 1024px) {
  .ov-card,
  .ov-toggle {
    box-shadow:
      0 1px 2px rgba(61, 58, 51, 0.3),
      0 1px 3px 1px rgba(61, 58, 51, 0.15);
  }
  .dark .ov-card,
  .dark .ov-toggle {
    box-shadow: 0 2px 16px rgba(0, 0, 0, 0.25);
  }
}
</style>
