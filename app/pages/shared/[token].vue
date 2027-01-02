<script setup lang="ts">
import { authClient } from "../../lib/auth-client"
import { RETURN_TO_PARAM } from "../../utils/auth-redirect"
import { openingDay } from "../../utils/first-day"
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
  needsCode: boolean
  openTripId: string | null
  destination: string
  startDate: string
  endDate: string
  status: string
  currencyCode: string
  days: SharedDay[]
}

const route = useRoute()
const token = route.params.token as string

const {
  data: trip,
  error,
  status: loadStatus,
  refresh,
} = useLazyFetch<SharedTrip>(`/api/shared/${token}`)
const codeNeeded = computed(() => error.value?.statusCode === 401)
const linkIsDead = computed(() => [400, 404, 410].includes(error.value?.statusCode ?? 0))

async function handleJoined(openTripId: string | null) {
  if (openTripId) await navigateTo(`/trips/${openTripId}`)
  else await refresh()
}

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
const mapBox = ref<HTMLElement | null>(null)
const tripMapRef = ref<{ centerOnActivity: (a: SharedActivity) => void } | null>(null)

function handleActivityClick(activity: SharedActivity) {
  highlightedActivityId.value = activity.id
  if (tripMapRef.value && activity.lat != null && activity.lng != null) {
    tripMapRef.value.centerOnActivity(activity)
    mapBox.value?.scrollIntoView({ behavior: "smooth", block: "nearest" })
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

const today = useCalendarToday()

// Derive the current day from data so SSR and client agree on first render —
// Vue does not rectify hydration class mismatches in production.
const currentDayId = computed(() => {
  if (activeDayId.value && sortedDays.value.some((d) => d.id === activeDayId.value)) {
    return activeDayId.value
  }
  return openingDay(sortedDays.value, today.value)
})

const activeDay = computed(() => sortedDays.value.find((d) => d.id === currentDayId.value) ?? null)

const onMap = (a: SharedActivity) => a.lat != null && a.lng != null
const mappable = computed(() => activeDay.value?.activities.some(onMap) ?? false)

const dayStrip = ref<HTMLElement | null>(null)
watch(
  currentDayId,
  async () => {
    await nextTick()
    const strip = dayStrip.value
    const tab = strip?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2
  },
  { flush: "post" },
)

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
    <div v-if="codeNeeded" class="py-8">
      <GuestJoinForm :token="token" @joined="handleJoined" />
    </div>
    <div v-else-if="error" role="alert" class="mx-auto max-w-md py-12 text-center">
      <template v-if="linkIsDead">
        <h1 class="font-display text-2xl text-sand-900">This link doesn't work any more</h1>
        <p class="mt-2 text-sand-600">
          It may have expired, or the owner stopped sharing. Ask them for a new one.
        </p>
        <AppButton look="primary" :to="signedIn ? '/dashboard' : '/'" class="mt-6">
          {{ signedIn ? "Go to my trips" : "Go home" }}
        </AppButton>
      </template>
      <template v-else>
        <h1 class="font-display text-2xl text-sand-900">Couldn't load this trip</h1>
        <p class="mt-2 text-sand-600">Check your connection and try again.</p>
        <AppButton
          look="primary"
          class="mt-6"
          :loading="loadStatus === 'pending'"
          @click="refresh()"
        >
          Try again
        </AppButton>
      </template>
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
        <p class="mt-1 flex items-center justify-center gap-1 text-sm text-sand-600">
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
          class="mt-2 inline-block rounded-full px-2.5 py-0.5 text-sm font-medium"
          :class="getTripStatus(trip.startDate, trip.endDate, trip.status).badgeClass"
        >
          {{ getTripStatus(trip.startDate, trip.endDate, trip.status).label }}
        </span>
        <div v-if="trip.openTripId || !trip.needsCode" class="mt-4 flex justify-center">
          <AppButton
            v-if="trip.openTripId"
            look="primary"
            icon="lucide:arrow-right"
            :to="`/trips/${trip.openTripId}`"
          >
            Open the full trip
          </AppButton>
          <AppButton
            v-else-if="signedIn"
            look="primary"
            icon="lucide:copy-plus"
            @click="copyOpen = true"
          >
            Copy this trip
          </AppButton>
          <AppButton v-else look="primary" icon="lucide:copy-plus" :to="signInToCopy">
            Sign in to copy this trip
          </AppButton>
        </div>
        <CopyTripModal
          v-if="!trip.needsCode"
          :open="copyOpen"
          :token="token"
          :day-count="sortedDays.length"
          :destination="trip.destination"
          @close="copyOpen = false"
        />
      </div>

      <!-- Day tabs -->
      <div
        ref="dayStrip"
        role="group"
        aria-label="Days"
        class="relative mt-8 flex gap-2 overflow-x-auto px-1 py-1 scrollbar-thin"
      >
        <button
          v-for="day in sortedDays"
          :key="day.id"
          type="button"
          :aria-pressed="day.id === currentDayId"
          class="focus-ring inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 py-2 text-sm font-medium transition active:scale-95"
          :class="
            day.id === currentDayId
              ? 'border-terra-400 bg-terra-50 text-terra-700'
              : 'border-sand-200 bg-white text-sand-700 hover:border-sand-300'
          "
          @click="activeDayId = day.id"
        >
          <span>
            Day {{ day.dayNumber }} &middot;
            <NuxtTime
              :datetime="day.date + 'T00:00:00Z'"
              time-zone="UTC"
              locale="en-US"
              weekday="short"
              month="short"
              day="numeric"
            />
          </span>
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
            class="relative rounded-2xl border bg-white p-4 transition sm:p-5"
            :class="[
              highlightedActivityId === activity.id
                ? 'border-terra-400 ring-2 ring-terra-200'
                : 'border-sand-200',
              onMap(activity) && 'hover:border-terra-300',
            ]"
          >
            <div class="flex items-start gap-3">
              <span
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cta text-sm font-bold text-white"
              >
                {{ index + 1 }}
              </span>
              <div class="min-w-0">
                <h2 class="text-base font-semibold text-sand-900">
                  <button
                    v-if="onMap(activity)"
                    type="button"
                    class="focus-ring rounded text-left after:absolute after:inset-0 after:rounded-2xl"
                    @click="handleActivityClick(activity)"
                  >
                    {{ activity.name }}<span class="sr-only">, show on map</span>
                  </button>
                  <template v-else>{{ activity.name }}</template>
                </h2>
                <p v-if="activity.description" class="mt-1 text-sm text-sand-600">
                  {{ activity.description }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-sand-500">
                  <span
                    v-if="activity.suggestedTime"
                    class="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2.5 py-0.5 text-sm font-semibold text-sand-700"
                  >
                    <Icon name="lucide:clock" class="h-3 w-3" />
                    {{ formatTime12h(activity.suggestedTime) }}
                  </span>
                  <a
                    v-if="activity.address"
                    :href="mapsLinkFor(activity)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="focus-ring relative z-10 -my-3 inline-flex min-w-0 max-w-full items-center gap-1.5 py-3 text-ocean-600 transition hover:text-terra-600"
                    :title="activity.address"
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
          <p
            v-if="!activeDay.activities.length"
            class="rounded-2xl border border-dashed border-sand-300 px-4 py-10 text-center text-sm text-sand-600"
          >
            Nothing planned for this day.
          </p>
        </div>

        <!-- Right: map -->
        <div
          v-if="mappable"
          ref="mapBox"
          class="order-first lg:order-none lg:w-[420px] lg:shrink-0"
        >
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
