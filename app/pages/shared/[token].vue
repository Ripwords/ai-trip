<script setup lang="ts">
import { authClient } from "../../lib/auth-client"
import { RETURN_TO_PARAM } from "../../utils/auth-redirect"
definePageMeta({ layout: "default" })

interface SharedActivity {
  id: string
  name: string
  type: string
  description: string | null
  address: string | null
  lat: number | null
  lng: number | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  tags: string[]
  sortOrder: number
  placeId: string | null
}

interface SharedDay {
  id: string
  dayNumber: number
  date: string
  activities: SharedActivity[]
}

interface SharedTrip {
  destination: string
  startDate: string
  endDate: string
  status: string
  currencyCode: string
  days: SharedDay[]
}

const route = useRoute()
const token = route.params.token as string

const { data: trip, error } = useLazyFetch<SharedTrip>(`/api/shared/${token}`)

// Copying needs an account. Signed-out visitors sign in and come back with
// ?copy=1, which reopens the dialog so they land where they left off.
const { data: session } = await authClient.useSession(useFetch)
const signedIn = computed(() => !!session.value?.user)
const copyOpen = ref(false)
const signInToCopy = computed(
  () => `/sign-in?${RETURN_TO_PARAM}=${encodeURIComponent(`/shared/${token}?copy=1`)}`,
)
onMounted(() => {
  if (route.query.copy === "1" && signedIn.value) copyOpen.value = true
})

const sharedTitle = computed(() =>
  trip.value ? `${trip.value.destination}: Shared Trip` : "Shared Trip",
)
const sharedDescription = computed(() =>
  trip.value
    ? `Check out this AI-planned itinerary for ${trip.value.destination} with ${trip.value.days?.length ?? 0} days of activities and verified places.`
    : "View a shared AI-planned travel itinerary.",
)

useSeoMeta({
  title: sharedTitle,
  description: sharedDescription,
  ogTitle: sharedTitle,
  ogDescription: sharedDescription,
  // Reachable by link only. noindex rather than a robots.txt block: link
  // previews (X in particular) refuse to fetch pages robots.txt disallows.
  robots: "noindex, nofollow",
})

useSchemaOrg([
  defineWebPage({
    "@type": "ItemPage",
    name: sharedTitle,
    description: sharedDescription,
    touristType: "Traveler",
  }),
])

const activeDayId = ref<string | null>(null)
const highlightedActivityId = ref<string | null>(null)
const tripMapRef = ref<{ centerOnActivity: (a: SharedActivity) => void } | null>(null)

function handleActivityClick(activity: SharedActivity) {
  highlightedActivityId.value = activity.id
  if (tripMapRef.value && activity.lat != null && activity.lng != null) {
    tripMapRef.value.centerOnActivity(activity)
  }
}

function handleMarkerClick(activity: { id: string }) {
  highlightedActivityId.value = activity.id
  const el = document.getElementById(`shared-activity-${activity.id}`)
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" })
  }
}

const sortedDays = computed(() => {
  if (!trip.value?.days) return []
  return [...trip.value.days].toSorted((a, b) => a.dayNumber - b.dayNumber)
})

// Derive the current day from data so SSR and client agree on first render —
// Vue does not rectify hydration class mismatches in production.
const currentDayId = computed(() => {
  if (activeDayId.value && sortedDays.value.some((d) => d.id === activeDayId.value)) {
    return activeDayId.value
  }
  return sortedDays.value[0]?.id ?? null
})

const activeDay = computed(() => sortedDays.value.find((d) => d.id === currentDayId.value) ?? null)

function mapsLinkFor(activity: SharedActivity): string {
  const base = "https://www.google.com/maps/search/?api=1&query="
  if (activity.lat != null && activity.lng != null) {
    return `${base}${activity.lat},${activity.lng}`
  }
  const q = [activity.name, activity.address].filter(Boolean).join(", ")
  return `${base}${encodeURIComponent(q)}`
}

// Place Photo rendering is temporarily disabled to eliminate
// Google Places Photo API spend. Activity rows keep a placeholder
// instead of a thumbnail.
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <div v-if="error" role="alert" class="text-center">
      <h1 class="font-display text-2xl text-sand-900">Trip Not Found</h1>
      <p class="mt-2 text-sand-600">This shared link may have expired or been removed.</p>
    </div>

    <!-- Loading skeleton -->
    <div v-else-if="!trip" role="status" aria-label="Loading shared trip" class="animate-pulse">
      <div class="flex flex-col items-center gap-3 text-center">
        <div class="h-8 w-56 rounded-lg bg-sand-200" />
        <div class="h-4 w-40 rounded bg-sand-200" />
        <div class="h-5 w-24 rounded-full bg-sand-200" />
      </div>
      <div class="mt-8 flex gap-2 overflow-hidden">
        <div v-for="n in 4" :key="n" class="h-11 w-28 shrink-0 rounded-full bg-sand-200" />
      </div>
      <div class="mt-6 flex flex-col gap-6 lg:flex-row">
        <div class="min-w-0 flex-1 space-y-3">
          <div v-for="n in 3" :key="n" class="h-28 rounded-2xl bg-sand-200" />
        </div>
        <div class="lg:w-[420px] lg:shrink-0">
          <div class="h-[260px] rounded-2xl bg-sand-200 sm:h-[320px]" />
        </div>
      </div>
    </div>

    <div v-else>
      <!-- Header -->
      <div class="text-center">
        <h1 class="font-display text-3xl text-sand-900">{{ trip.destination }}</h1>
        <p class="mt-1 flex items-center justify-center gap-1 text-sm text-sand-500">
          <Icon name="lucide:calendar" class="h-3.5 w-3.5" />
          <NuxtTime
            :datetime="trip.startDate + 'T00:00:00Z'"
            time-zone="UTC"
            locale="en-US"
            month="short"
            day="numeric"
          />
          -
          <NuxtTime
            :datetime="trip.endDate + 'T00:00:00Z'"
            time-zone="UTC"
            locale="en-US"
            month="short"
            day="numeric"
            year="numeric"
          />
        </p>
        <span
          class="mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
          :class="getTripStatus(trip.startDate, trip.endDate, trip.status).badgeClass"
        >
          {{ getTripStatus(trip.startDate, trip.endDate, trip.status).label }}
        </span>
        <div class="mt-4 flex justify-center">
          <button
            v-if="signedIn"
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
            @click="copyOpen = true"
          >
            <Icon name="lucide:copy-plus" class="h-4 w-4" />
            Copy this trip
          </button>
          <NuxtLink
            v-else
            :to="signInToCopy"
            class="flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
          >
            <Icon name="lucide:copy-plus" class="h-4 w-4" />
            Sign in to copy this trip
          </NuxtLink>
        </div>
        <CopyTripModal
          :open="copyOpen"
          :token="token"
          :day-count="sortedDays.length"
          :destination="trip.destination"
          @close="copyOpen = false"
        />
      </div>

      <!-- Day tabs -->
      <div class="mt-8 flex gap-2 overflow-x-auto pb-2 scrollbar-thin">
        <button
          v-for="day in sortedDays"
          :key="day.id"
          type="button"
          :aria-pressed="day.id === currentDayId"
          class="focus-ring inline-flex min-h-11 shrink-0 items-center rounded-full px-4 py-2.5 text-sm font-medium transition active:scale-95"
          :class="
            day.id === currentDayId
              ? 'bg-cta text-white shadow-sm'
              : 'bg-sand-100 text-sand-600 hover:bg-sand-200'
          "
          @click="activeDayId = day.id"
        >
          Day {{ day.dayNumber }} &middot;
          <NuxtTime
            :datetime="day.date + 'T00:00:00Z'"
            time-zone="UTC"
            locale="en-US"
            weekday="short"
            month="short"
            day="numeric"
          />
        </button>
      </div>

      <!-- Day content -->
      <div v-if="activeDay" class="mt-6 flex flex-col gap-6 lg:flex-row">
        <!-- Left: activity list -->
        <div class="min-w-0 flex-1 space-y-3">
          <div
            v-for="(activity, index) in activeDay.activities"
            :id="`shared-activity-${activity.id}`"
            :key="activity.id"
            role="button"
            tabindex="0"
            :aria-label="`Show ${activity.name} on map`"
            class="focus-ring cursor-pointer rounded-2xl border bg-white p-5 transition"
            :class="
              highlightedActivityId === activity.id
                ? 'border-terra-400 ring-2 ring-terra-200'
                : 'border-sand-200 hover:border-terra-300'
            "
            @click="handleActivityClick(activity)"
            @keydown.enter.prevent="handleActivityClick(activity)"
            @keydown.space.prevent="handleActivityClick(activity)"
          >
            <div class="flex items-start gap-3">
              <span
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cta text-xs font-bold text-white"
              >
                {{ index + 1 }}
              </span>
              <div class="min-w-0">
                <h4 class="text-base font-semibold text-sand-900">{{ activity.name }}</h4>
                <p v-if="activity.description" class="mt-1 text-sm text-sand-600">
                  {{ activity.description }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-sand-500">
                  <span
                    v-if="activity.suggestedTime"
                    class="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2.5 py-0.5 text-xs font-semibold text-sand-700"
                  >
                    <Icon name="lucide:clock" class="h-3 w-3" />
                    {{ formatTime12h(activity.suggestedTime) }}
                  </span>
                  <a
                    v-if="activity.address"
                    :href="mapsLinkFor(activity)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="-my-3 inline-flex min-w-0 max-w-full items-center gap-1.5 py-3 text-ocean-600 transition hover:text-terra-600"
                    :title="activity.address"
                    @click.stop
                  >
                    <Icon name="lucide:map-pin" class="h-3.5 w-3.5 shrink-0" />
                    <span
                      class="min-w-0 truncate underline decoration-ocean-300 underline-offset-2 hover:decoration-terra-400"
                      >{{ activity.address }}</span
                    >
                    <Icon name="lucide:external-link" class="h-3 w-3 shrink-0 opacity-50" />
                  </a>
                </div>
              </div>
            </div>
          </div>
          <p v-if="!activeDay.activities.length" class="text-center text-sm text-sand-500 py-8">
            No activities planned for this day.
          </p>
        </div>

        <!-- Right: map -->
        <div class="order-first lg:order-none lg:w-[420px] lg:shrink-0">
          <div
            class="h-[260px] overflow-hidden rounded-2xl shadow-lg sm:h-[320px] lg:sticky lg:top-8 lg:h-[calc(100dvh-200px)]"
          >
            <TripMap
              ref="tripMapRef"
              :activities="activeDay.activities"
              @marker-click="handleMarkerClick"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
