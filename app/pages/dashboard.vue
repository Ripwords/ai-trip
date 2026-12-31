<script setup lang="ts">
import { findNextFlight } from "#shared/utils/flight-order"
import { recapSeasonYear } from "#shared/utils/recap"
import { buildPassportHistory } from "#shared/utils/passport-history"
import type {
  DashboardFlight,
  DashboardPassport,
  DashboardVisaInfo,
} from "../utils/dashboard-briefing"
import {
  buildPreTripBriefing,
  daysUntilDate,
  getCountdownTrip,
  getPreTripCandidate,
  getTripJourneyKind,
} from "../utils/dashboard-briefing"
import { todayCard } from "../utils/today-card"
import { sceneForCountry } from "../utils/travel-scene"
import type { PassportFlight, PassportVisitedCountry } from "#shared/utils/passport-history"

definePageMeta({ layout: "app", keepalive: true })
useSeoMeta({
  title: "Trips",
  description: "Today's plan, your next trip and every trip you've made.",
})

const toast = useToast()
const { confirm } = useConfirm()

const { data: trips, error: tripsError, refresh } = useLazyFetch("/api/trips")
const {
  data: flights,
  error: flightsError,
  refresh: refreshFlights,
} = useLazyFetch<(DashboardFlight & PassportFlight)[]>("/api/flights")
const {
  data: visitedCountries,
  error: visitedError,
  refresh: refreshVisited,
} = useLazyFetch<PassportVisitedCountry[]>("/api/visited-countries")
const { data: passports, refresh: refreshPassports } = useLazyFetch<DashboardPassport[]>(
  "/api/user/passports/summary",
)

useKeepLastLoaded(trips, tripsError, () =>
  toast.error("Couldn't refresh your trips. Showing the last loaded list."),
)

useFreshOnReturn(() => {
  void refresh()
  void refreshFlights()
  void refreshVisited()
  void refreshPassports()
})

const today = useCalendarToday()
const todayDate = computed(() => new Date(`${today.value}T00:00:00`))

// Zero until mounted: the server can't know the viewer's clock, and both renders must match.
const nowMinutes = ref(0)
// An instant is the same in every zone, so hydration can reuse the server's.
const nowInstant = useState("dashboard-now", () => Date.now())
function readClock() {
  const now = new Date()
  nowInstant.value = now.getTime()
  nowMinutes.value = now.getHours() * 60 + now.getMinutes()
}
onMounted(readClock)
useEveryMinute(readClock)

const card = computed(() => todayCard(trips.value ?? [], today.value, nowMinutes.value))
const underWay = computed(
  () => new Set(card.value ? [card.value.tripId, ...card.value.alsoNow] : []),
)
/** The today card already speaks for its trip. */
const otherTrips = computed(() => trips.value?.filter((t) => t.id !== card.value?.tripId) ?? [])

const deleting = ref<string | null>(null)
async function handleDelete(tripId: string, destination: string) {
  if (deleting.value) return
  const ok = await confirm({
    title: "Delete trip",
    message: `Delete your trip to ${destination}? Its days, bookings and expenses go too. This can't be undone.`,
    confirmText: "Delete trip",
    destructive: true,
  })
  if (!ok) return

  deleting.value = tripId
  try {
    await $fetch(`/api/trips/${tripId}`, { method: "DELETE" })
  } catch {
    toast.error(`Couldn't delete your trip to ${destination}. Please try again.`)
    return
  } finally {
    deleting.value = null
  }
  if (trips.value) trips.value = trips.value.filter((trip) => trip.id !== tripId)
  toast.success(`Trip to ${destination} deleted.`)
  await refresh()
}

function getDayCount(start: string, end: string): number {
  return daysUntilDate(end, new Date(`${start}T00:00:00`)) + 1
}

const statusOf = (trip: { startDate: string; endDate: string; status: string }) =>
  getTripStatus(trip.startDate, trip.endDate, trip.status, { today: todayDate.value })

const FIRST_TRIPS = 6
const showAll = ref(false)
const searchQuery = ref("")

const sortedTrips = computed(() => {
  const rank = { ongoing: 0, upcoming: 1, completed: 2, cancelled: 3 } as const
  return (trips.value ?? []).toSorted((a, b) => {
    const aStatus = statusOf(a).status
    const bStatus = statusOf(b).status
    if (aStatus !== bStatus) return rank[aStatus] - rank[bStatus]
    // Soonest first while it is still ahead, latest first once it is over.
    const byStart = a.startDate.localeCompare(b.startDate)
    return aStatus === "completed" || aStatus === "cancelled" ? -byStart : byStart
  })
})

const filteredTrips = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return sortedTrips.value
  return sortedTrips.value.filter((t) => t.destination.toLowerCase().includes(q))
})
const shownTrips = computed(() =>
  showAll.value || searchQuery.value.trim()
    ? filteredTrips.value
    : filteredTrips.value.slice(0, FIRST_TRIPS),
)

const list = useTemplateRef<HTMLElement>("list")
async function showAllTrips() {
  showAll.value = true
  await nextTick()
  list.value?.querySelectorAll<HTMLElement>("a")[FIRST_TRIPS]?.focus()
}

const searchField = useTemplateRef<HTMLInputElement>("searchField")
function clearSearch() {
  searchQuery.value = ""
  searchField.value?.focus()
}

// December and January: point at the year's recap, if that year has travel in it.
const { data: recapYears } = useLazyFetch<{ years: number[] }>("/api/recap/years")
const seasonRecapYear = computed(() => {
  const year = recapSeasonYear(today.value)
  return year != null && recapYears.value?.years.includes(year) ? year : null
})

const hasStats = computed(() => {
  const history = buildPassportHistory({
    flights: flights.value ?? [],
    visitedCountries: visitedCountries.value ?? [],
    year: null,
    recentFlightLimit: 0,
  })
  return history.totalFlights > 0 || history.countries.length > 0
})

const nextFlight = computed(() =>
  findNextFlight(flights.value ?? [], today.value, nowInstant.value),
)
const nextFlightRoute = computed(() =>
  [nextFlight.value?.departureAirport, nextFlight.value?.arrivalAirport]
    .filter(Boolean)
    .join(" → "),
)

const nextTrip = computed(() => getCountdownTrip(otherTrips.value, flights.value, today.value))
const daysToNextTrip = computed(() => {
  if (!nextTrip.value) return ""
  const days = daysUntilDate(nextTrip.value.startDate, todayDate.value)
  return days === 1 ? "Tomorrow" : `In ${days} days`
})

const defaultPassport = computed(
  () => passports.value?.find((passport) => passport.isDefault) ?? passports.value?.[0] ?? null,
)
const nextTripLabel = computed(() => {
  const tripFlights = flights.value?.filter((flight) => flight.tripId === nextTrip.value?.id)
  return getTripJourneyKind(tripFlights, defaultPassport.value, nextTrip.value?.countryCode) ===
    "homebound"
    ? "Going home"
    : "Next trip"
})

const visaByCountry = ref<Record<string, DashboardVisaInfo> | null>(null)
const visaPassportCode = ref<string | null>(null)

watch(
  defaultPassport,
  async (passport) => {
    if (!passport) {
      visaByCountry.value = null
      visaPassportCode.value = null
      return
    }
    if (visaPassportCode.value === passport.countryCode) return

    try {
      visaByCountry.value = await $fetch("/api/visa/check-all", {
        query: { passport: passport.countryCode },
      })
      visaPassportCode.value = passport.countryCode
    } catch (e: unknown) {
      console.error("Failed to load visa readiness:", e)
      visaByCountry.value = null
      visaPassportCode.value = null
    }
  },
  { immediate: true },
)

const briefing = computed(() =>
  buildPreTripBriefing({
    trip: getPreTripCandidate(otherTrips.value, todayDate.value, flights.value),
    flights: flights.value,
    passports: passports.value ?? null,
    visaByCountry: visaByCountry.value,
    today: todayDate.value,
  }),
)
</script>

<template>
  <div class="flex flex-col gap-6 sm:gap-8">
    <h1 class="sr-only">Trips</h1>

    <TodayCard v-if="card" :card="card" />

    <PreTripBriefing v-if="briefing" :briefing="briefing" />

    <div
      v-else-if="nextFlight || nextTrip"
      class="relative overflow-hidden rounded-[1.75rem] border border-sand-200 bg-white p-3 pt-28"
    >
      <TravelScene band :kind="nextTrip ? sceneForCountry(nextTrip.countryCode) : 'sky'" />
      <div class="relative grid gap-3" :class="nextFlight && nextTrip ? 'sm:grid-cols-2' : ''">
        <!-- Keyed: NuxtTime keeps the server's date if the flight changes while hydrating. -->
        <NuxtLink
          v-if="nextFlight"
          :key="nextFlight.id"
          to="/flights"
          class="flex items-center gap-3 rounded-2xl border border-sand-200 bg-white p-4 transition hover:border-sand-300 focus-ring"
        >
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terra-50 text-terra-700"
          >
            <Icon name="lucide:plane" class="h-5 w-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm text-sand-600">Next flight</span>
            <span class="block font-display text-lg text-sand-900">{{
              nextFlight.flightNumber
            }}</span>
            <span v-if="nextFlightRoute" class="block text-sm text-sand-600">{{
              nextFlightRoute
            }}</span>
          </span>
          <span class="shrink-0 text-right text-sm text-sand-600">
            <NuxtTime
              class="block"
              :datetime="nextFlight.departureTime ?? nextFlight.flightDate + 'T00:00:00Z'"
              :time-zone="
                nextFlight.departureTime ? (nextFlight.departureTimeZone ?? undefined) : 'UTC'
              "
              locale="en-US"
              weekday="short"
              month="short"
              day="numeric"
            />
            <NuxtTime
              v-if="nextFlight.departureTime"
              class="block text-base font-medium text-sand-900"
              :datetime="nextFlight.departureTime"
              :time-zone="nextFlight.departureTimeZone ?? undefined"
              locale="en-US"
              hour="2-digit"
              minute="2-digit"
            />
          </span>
        </NuxtLink>

        <NuxtLink
          v-if="nextTrip"
          :to="`/trips/${nextTrip.id}`"
          class="flex items-center gap-3 rounded-2xl border border-sand-200 bg-white p-4 transition hover:border-sand-300 focus-ring"
        >
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600"
          >
            <Icon name="lucide:map-pin" class="h-5 w-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm text-sand-600">{{ nextTripLabel }}</span>
            <span class="block font-display text-lg text-sand-900">{{ nextTrip.destination }}</span>
          </span>
          <span class="shrink-0 text-right text-sm text-sand-600">
            <NuxtTime
              class="block"
              :datetime="nextTrip.startDate + 'T00:00:00Z'"
              time-zone="UTC"
              locale="en-US"
              weekday="short"
              month="short"
              day="numeric"
            />
            <span class="block text-base font-medium text-sand-900">{{ daysToNextTrip }}</span>
          </span>
        </NuxtLink>
      </div>
    </div>

    <NotificationPrompt v-if="briefing || nextTrip" />

    <div
      v-if="flightsError && !flights"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
    >
      <p class="min-w-0 text-sm text-sand-700">Couldn't load your flights.</p>
      <AppButton @click="refreshFlights()">Try again</AppButton>
    </div>

    <section id="your-trips" aria-labelledby="trips-heading">
      <div class="flex items-center justify-between gap-3">
        <h2 id="trips-heading" class="font-display text-2xl text-sand-900 sm:text-3xl">
          Your trips
        </h2>
        <AppButton
          v-if="trips?.length"
          :look="card ? 'secondary' : 'primary'"
          icon="lucide:plus"
          to="/trips/new"
        >
          New trip
        </AppButton>
      </div>

      <div
        v-if="tripsError && !trips"
        role="alert"
        class="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
      >
        <p class="min-w-0 text-sm text-sand-700">Couldn't load your trips.</p>
        <AppButton look="primary" @click="refresh()">Try again</AppButton>
      </div>

      <SkeletonDashboard v-else-if="!trips" class="mt-5" />

      <div
        v-else-if="!trips.length"
        class="relative mt-5 flex flex-col items-center overflow-hidden rounded-2xl border border-sand-200 bg-white px-5 pb-10 pt-36 text-center"
      >
        <TravelScene band kind="rail" />
        <h3 class="font-display text-xl text-sand-900">Plan your first trip</h3>
        <p class="mt-2 max-w-sm text-sm text-sand-600">
          Choose where and when. Fill in the days yourself, or ask for ideas and keep the ones you
          like.
        </p>
        <AppButton look="primary" icon="lucide:plus" to="/trips/new" class="mt-6">
          Plan a trip
        </AppButton>
      </div>

      <template v-else>
        <div v-if="sortedTrips.length > FIRST_TRIPS" class="relative mt-5 max-w-sm">
          <label for="trip-search" class="sr-only">Search trips by destination</label>
          <Icon
            name="lucide:search"
            class="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-sand-500"
            aria-hidden="true"
          />
          <input
            id="trip-search"
            ref="searchField"
            v-model="searchQuery"
            type="text"
            placeholder="Search by destination"
            class="min-h-11 w-full rounded-xl border border-sand-200 bg-white py-2 pl-10 pr-12 text-base text-sand-900 placeholder:text-sand-500 focus-ring sm:text-sm"
          />
          <AppButton
            v-if="searchQuery"
            look="quiet"
            icon="lucide:x"
            label="Clear search"
            class="!absolute right-0 top-0"
            @click="clearSearch"
          />
        </div>

        <p v-if="!shownTrips.length" role="status" class="mt-6 text-sm text-sand-600">
          No trips match &ldquo;{{ searchQuery.trim() }}&rdquo;.
        </p>

        <ul v-else ref="list" class="mt-5 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          <li
            v-for="trip in shownTrips"
            :key="trip.id"
            class="card-hover relative rounded-2xl border border-sand-200 bg-white"
          >
            <NuxtLink
              :to="`/trips/${trip.id}`"
              class="block h-full rounded-2xl p-5 focus-ring sm:p-6"
            >
              <h3
                class="font-display text-lg text-sand-900"
                :class="{ 'pr-10': trip._role === 'owner' }"
              >
                {{ trip.destination }}
              </h3>
              <p class="mt-1 text-sm text-sand-600">
                <NuxtTime
                  :datetime="trip.startDate + 'T00:00:00Z'"
                  time-zone="UTC"
                  locale="en-US"
                  month="short"
                  day="numeric"
                />
                –
                <NuxtTime
                  :datetime="trip.endDate + 'T00:00:00Z'"
                  time-zone="UTC"
                  locale="en-US"
                  month="short"
                  day="numeric"
                  year="numeric"
                />
              </p>
              <p class="mt-3 flex items-center gap-2 text-sm">
                <span
                  class="rounded-full px-2.5 py-0.5 font-medium"
                  :class="statusOf(trip).badgeClass"
                >
                  {{ underWay.has(trip.id) ? "Now" : statusOf(trip).label }}
                </span>
                <span class="text-sand-700">
                  {{ getDayCount(trip.startDate, trip.endDate) }}
                  {{ trip.startDate === trip.endDate ? "day" : "days" }}
                </span>
              </p>
            </NuxtLink>

            <AppButton
              v-if="trip._role === 'owner'"
              look="quiet-danger"
              icon="lucide:trash-2"
              :label="`Delete trip to ${trip.destination}`"
              :loading="deleting === trip.id"
              class="!absolute right-2 top-2"
              @click="handleDelete(trip.id, trip.destination)"
            />
          </li>
        </ul>

        <div v-if="shownTrips.length < filteredTrips.length" class="mt-5 flex justify-center">
          <AppButton @click="showAllTrips">Show all {{ filteredTrips.length }} trips</AppButton>
        </div>
      </template>
    </section>

    <PassportHero
      v-if="hasStats"
      :flights="flights ?? []"
      :visited-countries="visitedCountries ?? []"
      :flights-error="!!flightsError"
      :visited-error="!!visitedError"
      :variant="card || briefing ? 'slim' : 'full'"
    />

    <AppButton
      v-if="seasonRecapYear != null"
      :to="`/recap/${seasonRecapYear}`"
      icon="lucide:sparkles"
      class="self-start"
    >
      Your {{ seasonRecapYear }} in travel is ready
    </AppButton>
  </div>
</template>
