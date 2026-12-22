<script setup lang="ts">
import type { TripActivity, TripDay, TripResponse } from "~/types/trip"
import type { Proposal } from "~/types/proposal"
import type { RemovalImpact } from "~/utils/proposal-card"
import type { ReviewFinding } from "~/types/review"
import type { ChatMessage } from "~/components/AiDock.vue"
import { countryByAlpha2 } from "#shared/utils/countries"
import { parseSseFrames } from "../../utils/sse-parse"
import { flightJourneys, flightsOnDay } from "../../utils/flight-journeys"
import {
  compareFlightsByDeparture,
  isUpcomingFlight,
  type OrderableFlight,
} from "#shared/utils/flight-order"
import type { DiscussSseEvent } from "#shared/utils/discuss-sse"
import type { TripExpenseSummary } from "#shared/utils/expense-summary"
import type { ExpenseListParams } from "#shared/utils/expense-list"

definePageMeta({ layout: "app" })

type TransportMode = "driving" | "walking" | "transit" | "bicycling"

const transportModeOptions: { value: TransportMode; label: string; icon: string }[] = [
  { value: "driving", label: "Drive", icon: "lucide:car" },
  { value: "walking", label: "Walk", icon: "lucide:person-standing" },
  { value: "transit", label: "Transit", icon: "lucide:train" },
  { value: "bicycling", label: "Bike", icon: "lucide:bike" },
]

const route = useRoute()
const tripId = route.params.id as string

const {
  data: loadedTrip,
  status,
  error: loadError,
  refresh,
} = useLazyFetch<TripResponse>(`/api/trips/${tripId}`)
useKeepLastLoaded(loadedTrip, loadError, () =>
  toastError("Couldn't get the latest version of this trip. Reload the page to try again."),
)

const { heldIds, hold: holdDelete, undo: undoDelete, flush: flushDelete } = useHeldDelete()

const { trip, editTrip, editDay } = useVisibleTrip(loadedTrip, heldIds)

const tripDisplayName = computed(() => {
  const t = trip.value
  if (!t) return "Trip"
  if (t.name) return t.name
  const c = t.countryCode ? countryByAlpha2.get(t.countryCode) : null
  if (c) return `Trip to ${c.name}`
  // Legacy fallback for trips that haven't been migrated yet
  return t.destination || "Untitled trip"
})

const tripTitle = computed(() => tripDisplayName.value)
const tripDescription = computed(() =>
  trip.value
    ? `AI-planned itinerary for ${tripDisplayName.value}. View and edit your travel plans with verified places.`
    : "View and edit your AI-planned travel itinerary.",
)

useSeoMeta({
  title: tripTitle,
  description: tripDescription,
})

const { data: ideas, refresh: refreshIdeas } = useLazyFetch<
  {
    id: string
    name: string
    type: string | null
    address: string | null
    lat: number | null
    lng: number | null
    placeId: string | null
  }[]
>(`/api/trips/${tripId}/ideas`)

/**
 * Filter/sort state for the expense list (#49). It is a query object rather
 * than a client-side filter: `useLazyFetch` refetches when it changes, so the
 * database does the work and the browser never holds rows it is not showing.
 */
const expenseQuery = ref<ExpenseListParams>({
  category: "",
  payerId: "",
  from: "",
  to: "",
  sort: "createdAt",
  order: "desc",
  limit: String(EXPENSE_PAGE_SIZE_DEFAULT),
})

const { data: expensePage, refresh: refreshExpensesList } = useLazyFetch(
  `/api/trips/${tripId}/expenses`,
  { query: expenseQuery },
)

/** Pages fetched by "Load more"; the first page lives in `expensePage`. */
type LoadedExpense = NonNullable<typeof expensePage.value>["items"][number]
const extraExpenses = ref<LoadedExpense[]>([])
const expenseCursor = ref<string | null>(null)
const loadingMoreExpenses = ref(false)

watch(expensePage, (page) => {
  extraExpenses.value = []
  expenseCursor.value = page?.nextCursor ?? null
})

const expensesList = computed<LoadedExpense[]>(() => [
  ...(expensePage.value?.items ?? []),
  ...extraExpenses.value,
])

async function loadMoreExpenses() {
  const cursor = expenseCursor.value
  if (!cursor || loadingMoreExpenses.value) return
  loadingMoreExpenses.value = true
  try {
    const page = await $fetch(`/api/trips/${tripId}/expenses`, {
      query: { ...expenseQuery.value, cursor },
    })
    extraExpenses.value = [...extraExpenses.value, ...page.items]
    expenseCursor.value = page.nextCursor
  } catch (e: unknown) {
    console.error("Failed to load more expenses:", e)
    toastError("Couldn't load more expenses. Please try again.")
  } finally {
    loadingMoreExpenses.value = false
  }
}

/**
 * Every matching expense, not just the loaded pages — CSV and PDF must export
 * what the user filtered to, not what happens to be scrolled into view. The
 * per-trip cap is 200 rows, which is also the maximum page size, so this is
 * always a single request.
 */
async function fetchAllFilteredExpenses(): Promise<LoadedExpense[]> {
  const page = await $fetch(`/api/trips/${tripId}/expenses`, {
    query: { ...expenseQuery.value, limit: String(EXPENSE_PAGE_SIZE_MAX), cursor: "" },
  })
  return page.items
}

const { downloadCsv } = useExportExpenses()

async function exportExpensesCsv() {
  try {
    downloadCsv(
      trip.value?.destination ?? "trip",
      await fetchAllFilteredExpenses(),
      trip.value?.currencyCode ?? "USD",
    )
  } catch (e: unknown) {
    console.error("Failed to export expenses:", e)
    toastError("Couldn't export the expenses. Please try again.")
  }
}

/**
 * The single server-computed answer to "what does this trip cost" (#38).
 * Three components used to each add up their own version of this in the
 * browser and disagree; they now all render these numbers.
 */
const { data: expenseSummary, refresh: refreshExpenseSummary } = useLazyFetch<TripExpenseSummary>(
  `/api/trips/${tripId}/expenses/summary`,
  // "Today" has to come from the viewer's own calendar. The server used to
  // derive it from `new Date().toISOString()`, which is UTC, so burn rate and
  // elapsed days were a day out for everyone east or west of it.
  { query: { today: todayCalendarDate() } },
)

/** The list and the summary are two views of the same data; refresh together. */
async function refreshExpenses() {
  await Promise.all([refreshExpensesList(), refreshExpenseSummary()])
}

const { data: tripFlights, refresh: refreshFlights } = useLazyFetch(`/api/trips/${tripId}/flights`)

/** The viewer's calendar day; hydration-safe (`useCalendarToday`). */
const todayDate = useCalendarToday()

const sortedTripFlights = computed(() => {
  if (!tripFlights.value) return []
  const today = todayDate.value
  return [...tripFlights.value].toSorted((a, b) => {
    const aUpcoming = isUpcomingFlight(a as OrderableFlight, today)
    const bUpcoming = isUpcomingFlight(b as OrderableFlight, today)
    // Upcoming flights first
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1
    const cmp = compareFlightsByDeparture(a as OrderableFlight, b as OrderableFlight)
    // Upcoming: ascending, Past: descending
    return aUpcoming ? cmp : -cmp
  })
})

const { flightListItems, layoverCoveredFlightIds } = useLayoverDetection(
  sortedTripFlights as unknown as Ref<
    {
      id: string
      flightNumber: string
      flightDate: string
      departureAirport: string | null
      arrivalAirport: string | null
      departureTime: string | null
      arrivalTime: string | null
      scheduledDepartureTime: string | null
      actualDepartureTime: string | null
      scheduledArrivalTime: string | null
      actualArrivalTime: string | null
      arrivalTimeLocal?: string | null
      departureTimeZone: string | null
      arrivalTimeZone: string | null
      [key: string]: unknown
    }[]
  >,
)

const { data: tripMembers } = useLazyFetch<
  {
    userId: string
    user: { name: string; image: string | null }
    role: string
    status: string
  }[]
>(`/api/trips/${tripId}/members`)

const { data: participantsMap, refresh: refreshParticipants } = useLazyFetch<
  Record<string, { userId: string; name: string; image: string | null }[]>
>(`/api/trips/${tripId}/participants`)

async function handleToggleParticipant(activityId: string, userId: string) {
  const current = participantsMap.value?.[activityId] ?? []
  const isAssigned = current.some((p) => p.userId === userId)
  try {
    if (isAssigned) {
      await $fetch(`/api/trips/${tripId}/activities/${activityId}/participants/${userId}`, {
        method: "DELETE",
      })
    } else {
      await $fetch(`/api/trips/${tripId}/activities/${activityId}/participants`, {
        method: "POST",
        body: { userId },
      })
    }
    await refreshParticipants()
  } catch (e: unknown) {
    console.error("Failed to toggle participant:", e)
    toastError("Could not update who is assigned. Please try again.")
  }
}

// Two separate AI loading signals so the chat doesn't hide the activity list.
// - aiChatLoading: discuss endpoint is replying (chat-only; does not mutate the day)
// - aiMutating: a flow that rewrites activities is in flight (fill-gaps / optimize / generate-full)
// During `aiMutating` the DaySection stays visible but dims + goes readonly (so
// the day never blanks out mid-rewrite), while the AiDock's typing indicator
// binds to a computed OR of both so it lights up for any AI work.
const aiChatLoading = ref(false)
const aiMutating = ref(false)
const aiLoading = computed(() => aiChatLoading.value || aiMutating.value)
const editingActivity = ref<TripActivity | null>(null)
const editModalOpen = ref(false)
const savingActivity = ref(false)
const highlightedActivityId = ref<string | null>(null)
const tripMapRef = ref<InstanceType<typeof TripMap> | null>(null)
const activityLogRef = ref<{ refresh: () => void } | null>(null)
const logRefreshKey = ref(0)
const storageKeyTab = `trip-${tripId}-tab`
const storageKeyDay = `trip-${tripId}-day`

type TabValue =
  | "overview"
  | "itinerary"
  | "review"
  | "notes"
  | "expenses"
  | "reservations"
  | "team"
  | "flights"
const validTabs: TabValue[] = [
  "overview",
  "itinerary",
  "review",
  "notes",
  "expenses",
  "reservations",
  "team",
  "flights",
]
const activeTab = ref<TabValue>("itinerary")

// Restore tab from sessionStorage on client mount
onMounted(() => {
  const stored = sessionStorage.getItem(`trip-${tripId}-tab`)
  const match = validTabs.find((t) => t === stored)
  if (match) activeTab.value = match
})
const activeDayId = ref<string | null>(null)
const showSettingsSheet = ref(false)
const settingsFocusField = ref<"country" | null>(null)

function openSettings(focus: "country" | null = null) {
  settingsFocusField.value = focus
  showSettingsSheet.value = true
}

function handleExportKml() {
  if (!trip.value) return
  downloadKml(
    trip.value.destination,
    sortedDays.value.map((d) => ({
      dayNumber: d.dayNumber,
      date: d.date,
      activities: d.activities,
    })),
  )
}

// A derived booking's hotel and nights live on the day that owns the stay —
// send the user there rather than letting them retype it in the Bookings tab.
function handleEditBookingInItinerary(dayId: string | null) {
  if (dayId) {
    handleNavigateToDay(dayId)
    return
  }
  activeTab.value = "itinerary"
  if (import.meta.client) sessionStorage.setItem(storageKeyTab, "itinerary")
}

function handleNavigateToDay(dayId: string) {
  activeDayId.value = dayId
  activeTab.value = "itinerary"
  if (import.meta.client) {
    sessionStorage.setItem(storageKeyTab, "itinerary")
    sessionStorage.setItem(storageKeyDay, dayId)
  }
}

const stayEditorOpen = ref(false)
const accommodationSectionRef = ref<{ openEditor: () => void } | null>(null)

async function handleReviewFix(finding: ReviewFinding) {
  const fix = reviewFix(finding, !isViewer.value)
  if (!fix) return
  if (fix.kind === "add-activity") {
    handleAddActivity(fix.dayId)
    return
  }
  if (fix.kind === "edit-activity") {
    const activity = sortedDays.value
      .flatMap((d) => d.activities)
      .find((a) => a.id === fix.activityId)
    if (activity) {
      handleEditActivity(activity)
      return
    }
    // The stop was deleted after the review ran. Show its day instead.
    if (!fix.dayId) return
  }
  handleNavigateToDay(fix.dayId)
  if (fix.kind !== "stay") return
  await nextTick()
  accommodationSectionRef.value?.openEditor()
}

const { downloadPdf } = useExportPdf()

async function handleExportPdf() {
  if (!trip.value) return
  try {
    const reservations = await $fetch<
      {
        type: string
        status: string
        name: string
        confirmationNumber: string | null
        provider: string | null
        startDate: string | null
        endDate: string | null
        amount: string | null
      }[]
    >(`/api/trips/${tripId}/reservations`)
    await downloadPdf({
      destination: trip.value.destination,
      startDate: trip.value.startDate,
      endDate: trip.value.endDate,
      currencyCode: trip.value.currencyCode ?? "USD",
      budget: trip.value.budget ?? null,
      days: sortedDays.value,
      // The whole filtered set, not the pages loaded so far (#49).
      expenses: await fetchAllFilteredExpenses(),
      reservations,
    })
  } catch (e: unknown) {
    console.error("Failed to export PDF:", e)
    toastError("Could not export the PDF. Please try again.")
  }
}

async function updateTripField(field: string, value: string) {
  if (!trip.value) return
  try {
    await $fetch(`/api/trips/${tripId}`, {
      method: "PUT",
      body: { [field]: value },
    })
    await refresh()
  } catch (e: unknown) {
    console.error(`Failed to update ${field}:`, e)
    toastError("Could not save your change. Please try again.")
  }
}

const { confirm } = useConfirm()
const {
  error: toastError,
  success: toastSuccess,
  info: toastInfo,
  withAction: toastWithAction,
  dismiss: dismissToast,
} = useToast()
const { remember: rememberDay, restore: restoreDay } = useDayUndo(tripId)

// Trip flights
async function deleteTripFlight(flightId: string) {
  const ok = await confirm({
    title: "Delete flight",
    message: "Are you sure you want to delete this flight?",
    confirmText: "Delete",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/flights/${flightId}`, { method: "DELETE" })
    await refreshFlights()
  } catch (e: unknown) {
    console.error("Failed to delete flight:", e)
    toastError("Could not delete the flight. Please try again.")
  }
}

const currencyConverting = ref(false)

async function handleCurrencyChange(newCurrency: string) {
  if (!trip.value || newCurrency === trip.value.currencyCode) return
  const oldCurrency = trip.value.currencyCode || "USD"

  const ok = await confirm({
    title: "Convert currency",
    message: `Convert all costs and expenses from ${oldCurrency} to ${newCurrency} using live exchange rates?`,
    confirmText: "Convert",
  })
  if (!ok) return

  currencyConverting.value = true
  try {
    await $fetch(`/api/trips/${tripId}/convert-currency`, {
      method: "POST",
      body: { from: oldCurrency, to: newCurrency },
    })
    await refresh()
    toastSuccess(`Converted costs from ${oldCurrency} to ${newCurrency}.`)
  } catch (e: unknown) {
    console.error("Failed to convert currency:", e)
    toastError("Could not convert the currency. Please try again.")
  } finally {
    currencyConverting.value = false
  }
}

async function updatePreference(
  key: string,
  value: string | string[] | number | null,
): Promise<boolean> {
  if (!trip.value) return false
  const currentPrefs = trip.value.preferences ?? {}
  // `null` means "clear this preference" and is sent through as-is — the server
  // schema accepts it and every reader treats null and absent alike. Other
  // falsy values (empty string, empty array) still collapse to undefined, which
  // is how the selects above have always cleared themselves.
  const updatedPrefs = { ...currentPrefs, [key]: value === null ? null : value || undefined }
  try {
    await $fetch(`/api/trips/${tripId}`, {
      method: "PUT",
      body: { preferences: updatedPrefs },
    })
    if (key === "transportMode") {
      await recomputeSegmentsForAllDays()
    }
    await refresh()
    return true
  } catch (e: unknown) {
    console.error("Failed to update preferences:", e)
    toastError("Could not save your preference. Please try again.")
    return false
  }
}
let sessionRestored = false

if (import.meta.client) {
  watch(activeTab, (val) => sessionStorage.setItem(storageKeyTab, val))
  watch(activeDayId, (val) => {
    if (sessionRestored) sessionStorage.setItem(storageKeyDay, val ?? "")
  })
}
const addActivityModal = ref<{
  open: boolean
  dayId: string
  dayNumber: number
}>({ open: false, dayId: "", dayNumber: 1 })

const TripMap = resolveComponent("TripMap") as ReturnType<typeof defineComponent>

const allActivities = computed(() => {
  if (!trip.value?.days) return []
  return trip.value.days
    .toSorted((a, b) => a.dayNumber - b.dayNumber)
    .flatMap((day) => day.activities)
})

const hasActivities = computed(() => sortedDays.value.some((d) => d.activities.length > 0))

const sortedDays = computed(() => {
  if (!trip.value?.days) return []
  return [...trip.value.days].toSorted((a, b) => a.dayNumber - b.dayNumber)
})

const dayWeeks = computed(() => {
  const groups: (typeof sortedDays.value)[] = []
  for (let i = 0; i < sortedDays.value.length; i += 7) {
    groups.push(sortedDays.value.slice(i, i + 7))
  }
  return groups
})

const dayStripRef = ref<HTMLElement | null>(null)

async function scrollActiveDayIntoView() {
  await nextTick()
  if (!activeDayId.value || !dayStripRef.value) return
  const el = dayStripRef.value.querySelector<HTMLElement>(`[data-day-id="${activeDayId.value}"]`)
  el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
}

watch([activeDayId, activeTab], () => {
  if (activeTab.value === "itinerary") scrollActiveDayIntoView()
})

const activeDay = computed(() => sortedDays.value.find((d) => d.id === activeDayId.value) ?? null)

const activeDayActivities = computed(() => activeDay.value?.activities ?? [])

const activeTransportMode = computed<TransportMode>(
  () => trip.value?.preferences?.transportMode ?? "driving",
)

const transportUpdating = ref(false)

// Compact transport picker (mobile only — see the itinerary controls row).
const showTransportMenu = ref(false)
const transportMenuRef = ref<HTMLElement | null>(null)
const activeTransportOption = computed(
  () =>
    transportModeOptions.find((m) => m.value === activeTransportMode.value) ??
    transportModeOptions[0]!,
)
const activeTransportIcon = computed(() => activeTransportOption.value.icon)
const activeTransportLabel = computed(() => activeTransportOption.value.label)

function closeTransportMenuOnOutsideClick(e: MouseEvent) {
  if (!showTransportMenu.value) return
  if (!transportMenuRef.value?.contains(e.target as Node)) showTransportMenu.value = false
}
function closeTransportMenuOnEscape(e: KeyboardEvent) {
  if (e.key === "Escape") showTransportMenu.value = false
}
onMounted(() => {
  if (!import.meta.client) return
  document.addEventListener("click", closeTransportMenuOnOutsideClick)
  document.addEventListener("keydown", closeTransportMenuOnEscape)
})
onBeforeUnmount(() => void flushDelete())
onUnmounted(() => {
  if (!import.meta.client) return
  document.removeEventListener("click", closeTransportMenuOnOutsideClick)
  document.removeEventListener("keydown", closeTransportMenuOnEscape)
})

async function recomputeSegmentsForAllDays() {
  await Promise.all(
    sortedDays.value
      .filter((d) => d.activities.filter((a) => a.lat != null && a.lng != null).length >= 2)
      .map((d) =>
        $fetch(`/api/trips/${tripId}/days/${d.id}/segments`, {
          method: "POST",
        }),
      ),
  )
}

const activeDayStartLocation = computed(() => {
  const day = activeDay.value
  if (!day) return null
  const days = sortedDays.value
  const index = days.findIndex((d) => d.id === day.id)
  const previousDay = index > 0 ? days[index - 1] : null

  if (previousDay?.accommodationName) {
    return {
      name: previousDay.accommodationName,
      address: previousDay.accommodationAddress,
      lat: previousDay.accommodationLat,
      lng: previousDay.accommodationLng,
    }
  }

  return null
})

const activeDayEndAccommodation = computed(() => {
  const day = activeDay.value
  if (!day?.accommodationName) return null
  return {
    name: day.accommodationName,
    address: day.accommodationAddress,
    lat: day.accommodationLat,
    lng: day.accommodationLng,
  }
})

const activeDayMapsUrl = computed(() =>
  getGoogleMapsDirectionsUrl(
    activeDayActivities.value,
    activeTransportMode.value,
    activeDayStartLocation.value?.lat != null && activeDayStartLocation.value.lng != null
      ? { lat: activeDayStartLocation.value.lat, lng: activeDayStartLocation.value.lng }
      : null,
  ),
)

interface TripFlightRow {
  flightNumber: string
  flightDate: string
  departureAirport: string | null
  arrivalAirport: string | null
  departureTime: string | null
  arrivalTime: string | null
  departureDate: string | null
  arrivalDate: string | null
  departureAirportLat: number | null
  departureAirportLng: number | null
  arrivalAirportLat: number | null
  arrivalAirportLng: number | null
  departureAirportName: string | null
  arrivalAirportName: string | null
  departureTimeZone: string | null
  arrivalTimeZone: string | null
}

const tripJourneys = computed(() => flightJourneys(sortedTripFlights.value as TripFlightRow[]))

const activeDayFlights = computed(() => {
  const day = activeDay.value
  return day ? flightsOnDay(tripJourneys.value, day.date) : { arrival: null, departure: null }
})

const activeDayArrivalFlight = computed(() => {
  const match = activeDayFlights.value.arrival
  if (!match) return null
  return {
    flightNumber: match.flightNumber,
    time: match.arrivalTime,
    timeZone: match.arrivalTimeZone,
    airport: match.arrivalAirport,
  }
})

const activeDayDepartureFlight = computed(() => {
  const match = activeDayFlights.value.departure
  if (!match) return null
  return {
    flightNumber: match.flightNumber,
    time: match.departureTime,
    timeZone: match.departureTimeZone,
    airport: match.departureAirport,
  }
})

interface AirportMarker {
  code: string
  name: string | null
  lat: number
  lng: number
  variant: "arrival" | "departure"
}

function airportMarkers(flights: {
  arrival: TripFlightRow | null
  departure: TripFlightRow | null
}): AirportMarker[] {
  const markers: AirportMarker[] = []
  const { arrival, departure } = flights
  if (
    arrival?.arrivalAirport &&
    arrival.arrivalAirportLat != null &&
    arrival.arrivalAirportLng != null
  ) {
    markers.push({
      code: arrival.arrivalAirport,
      name: arrival.arrivalAirportName,
      lat: arrival.arrivalAirportLat,
      lng: arrival.arrivalAirportLng,
      variant: "arrival",
    })
  }
  if (
    departure?.departureAirport &&
    departure.departureAirportLat != null &&
    departure.departureAirportLng != null
  ) {
    markers.push({
      code: departure.departureAirport,
      name: departure.departureAirportName,
      lat: departure.departureAirportLat,
      lng: departure.departureAirportLng,
      variant: "departure",
    })
  }
  return markers
}

/** Every airport the traveler lands at or leaves from during the trip's days. */
const tripAirports = computed<AirportMarker[]>(() => {
  const seen = new Set<string>()
  return sortedDays.value
    .flatMap((d) => airportMarkers(flightsOnDay(tripJourneys.value, d.date)))
    .filter((m) => {
      const key = `${m.variant}:${m.code}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
})

const activeDayAirports = computed<AirportMarker[]>(() => airportMarkers(activeDayFlights.value))

async function handleTransportModeChange(mode: TransportMode) {
  if (mode === activeTransportMode.value || transportUpdating.value) return
  transportUpdating.value = true
  try {
    await updatePreference("transportMode", mode)
  } finally {
    transportUpdating.value = false
  }
}

// The server knows neither the traveler's date nor the stored day, so no day is
// open until the page has mounted. Picking one earlier breaks hydration.
const mounted = ref(false)
onMounted(() => (mounted.value = true))

// Set activeDayId: prioritize today's date > sessionStorage > first day
watch(
  [sortedDays, mounted],
  ([days, isMounted]) => {
    if (!isMounted || days.length === 0) return

    if (!sessionRestored) {
      sessionRestored = true

      // Priority 1: If one of the days matches today, jump to it
      const today = todayCalendarDate()
      const todayDay = days.find((d) => d.date === today)
      if (todayDay) {
        activeDayId.value = todayDay.id
        return
      }

      // Priority 2: Restore from sessionStorage
      const storedDay = sessionStorage.getItem(storageKeyDay)
      if (storedDay && days.some((d) => d.id === storedDay)) {
        activeDayId.value = storedDay
        return
      }
    }

    // If current day is valid, keep it
    if (activeDayId.value && days.some((d) => d.id === activeDayId.value)) return

    // Default to first day
    activeDayId.value = days[0]!.id
  },
  { immediate: true },
)

// Auto re-enrich activities missing coordinates (e.g. Google Places was down during creation)
// Each day is attempted at most once per page session to avoid retry loops and wasted API calls
const enrichAttemptedDays = new Set<string>()

watch(
  sortedDays,
  (days) => {
    if (!import.meta.client || !trip.value) return

    for (const day of days) {
      if (enrichAttemptedDays.has(day.id)) continue

      const hasUnenriched = day.activities.some((a) => a.lat == null || a.lng == null)
      if (!hasUnenriched) continue

      enrichAttemptedDays.add(day.id)

      $fetch(`/api/trips/${tripId}/days/${day.id}/enrich`, { method: "POST" })
        .then((result) => {
          if (result.enriched > 0) refresh()
        })
        .catch(() => {})
    }
  },
  { immediate: true },
)

const dayLabels = computed<Record<string, string>>(() =>
  Object.fromEntries((trip.value?.days ?? []).map((d) => [d.id, `Day ${d.dayNumber}`])),
)

const aiInput = ref("")
const aiMessages = ref<ChatMessage[]>([])
const aiUsage = ref<{
  used: number
  limit: number
  remaining: number
  thinkingAvailable: boolean
} | null>(null)
const { enabled: thinkingEnabled, toggle: toggleThinking } = useThinkingMode()

// The persisted transcript. `server: false` on purpose: this is per-user data
// keyed on the session cookie, and anything fetched during SSR is serialised
// into the rendered payload. This route is not ISR today, but the landing page
// is, and a cached render containing one member's conversation is not a bug you
// get to notice — so the request only ever happens in the browser. The type
// comes from the route handler via Nuxt's typed `$fetch`; it is not restated.
const { data: chatHistory, refresh: refreshChatHistory } = useLazyFetch(
  `/api/trips/${tripId}/chat`,
  { server: false },
)

// Hydrate the dock once, when history lands. Guarded on an empty thread so a
// slow history response can never clobber a turn the user already started —
// and so a later `refresh()` doesn't wipe the live conversation.
watch(
  chatHistory,
  (rows) => {
    if (!rows || rows.length === 0 || aiMessages.value.length > 0) return
    aiMessages.value = rows.map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      toolCallSummary: r.toolCallSummary,
      proposals: r.proposals,
      // Three states, from the server, per proposal — this used to stamp every
      // restored card "dismissed", which hid the Applied receipt and the Undo
      // button along with it. `superseded` carries the guard that reasoning was
      // really reaching for: a card whose day has changed since is shown, and
      // explained, but not actionable.
      //
      // Note what is NOT restored: `proposalUndoable`. Undo posts a snapshot
      // held in this page's memory (`useDayUndo`), so nothing applied in an
      // earlier session can be undone and the dock must not offer it.
      // The transcript row id — identical to the local id for a restored
      // message, and filled in from the `done` frame for a live one.
      serverId: r.id,
      proposalStates: Object.fromEntries(
        Object.entries(r.proposalStates).map(([pid, s]) => [pid, s.state]),
      ),
      proposalSuperseded: Object.fromEntries(
        Object.entries(r.proposalStates).map(([pid, s]) => [pid, s.superseded]),
      ),
      timestamp: new Date(r.createdAt).getTime(),
    }))
  },
  { immediate: true },
)

const {
  run: runFullItinerary,
  running: generatingItinerary,
  currentDayIndex: generatingDayIndex,
  totalDays: generatingDayTotal,
  currentDayLabel: generatingDayLabel,
  errorMessage: generateErrorMessage,
  noticeMessage: generateNoticeMessage,
  added: generatedStops,
  clearAdded: clearGeneratedStops,
  discardRun: discardGenerationRun,
} = useGenerateFullItinerary(tripId)

async function refreshAiUsage() {
  try {
    aiUsage.value = await $fetch("/api/ai/usage")
  } catch (e: unknown) {
    // Non-fatal: the credit counter simply stays blank. But it is NOT silent —
    // `thinkingAvailable` rides this response and gates the composer's thinking
    // toggle with v-if, so a failure here and a server that genuinely has no
    // DeepSeek key look identical in the UI. Log it so the two can be told apart.
    console.warn("[trip] AI usage unavailable; thinking toggle will stay hidden:", e)
  }
}

// Fetch on mount, not only in the `finally` of an AI action.
// `aiUsage` used to stay null until the first generate/discuss call completed,
// and because the thinking toggle is `v-if="thinkingAvailable"` off this same
// object, the control was hidden until AFTER the user had already sent the
// message they would have wanted it for. The usage counter has the same
// problem, just less visibly — it renders blank instead of disappearing.
onMounted(refreshAiUsage)

const aiStarters = useDiscussionStarters(
  trip as unknown as Ref<{
    id: string
    destination: string
    days: {
      id: string
      dayNumber: number
      accommodationName: string | null
      activities: { id: string; name: string; type: string }[]
    }[]
  } | null>,
  activeDay as unknown as Ref<{
    id: string
    dayNumber: number
    accommodationName: string | null
    activities: { id: string; name: string; type: string }[]
  } | null>,
)

function makeMessageId() {
  return crypto.randomUUID()
}

let aiAbort: AbortController | null = null

async function handleAiSubmit(text: string) {
  if (!trip.value) return
  const userMsg: ChatMessage = {
    id: makeMessageId(),
    role: "user",
    content: text,
    timestamp: Date.now(),
  }
  aiMessages.value = [...aiMessages.value, userMsg]
  aiInput.value = ""
  aiChatLoading.value = true
  const controller = new AbortController()
  aiAbort = controller

  // The assistant bubble is appended EMPTY and mutated as events arrive — that
  // is what makes tool lines and text appear live.
  const assistantId = makeMessageId()
  aiMessages.value = [
    ...aiMessages.value,
    {
      id: assistantId,
      role: "assistant",
      content: "",
      toolCallSummary: [],
      timestamp: Date.now(),
    },
  ]

  const patch = (fn: (m: ChatMessage) => ChatMessage) => {
    aiMessages.value = aiMessages.value.map((m) => (m.id === assistantId ? fn(m) : m))
  }

  let streamOpened = false

  try {
    const body = {
      messages: aiMessages.value
        // Drop empty turns: a historical empty assistant message (from the
        // pre-fix silent-reply bug) would fail the server's content min(1)
        // validation and brick the chat for every subsequent send. The
        // just-appended streaming placeholder is empty too, so this also keeps
        // it out of its own request.
        .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim().length > 0)
        .slice(-20)
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      dayId: activeDay.value?.id,
      thinking: thinkingEnabled.value,
    }

    const res = await fetch(`/api/trips/${tripId}/discuss`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    if (!res.ok || !res.body) {
      // Pre-flight rejection (429 limit, 400 injection) — no stream was opened.
      const detail = await res.json().catch(() => null)
      throw new Error(
        (detail as { message?: string } | null)?.message ?? "AI is unavailable right now",
      )
    }

    streamOpened = true
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ""
    let streamError = ""

    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const { frames, rest } = parseSseFrames(buf)
      buf = rest

      for (const frame of frames) {
        // Cast through the shared DiscussSseEvent union (shared/utils/discuss-sse.ts)
        // rather than an ad hoc literal per branch — a field rename on either side
        // (e.g. delta -> text) now breaks the build instead of silently reading
        // `undefined` at runtime. The `as` here is unavoidable: SSE payloads are
        // JSON.parse'd `unknown` and this is the only boundary where the network
        // meets the type system.
        const payload: unknown = JSON.parse(frame.data)
        if (frame.event === "tool") {
          const { line } = payload as Extract<DiscussSseEvent, { event: "tool" }>["data"]
          patch((m) => ({ ...m, toolCallSummary: [...(m.toolCallSummary ?? []), line] }))
        } else if (frame.event === "text") {
          const { delta } = payload as Extract<DiscussSseEvent, { event: "text" }>["data"]
          patch((m) => ({ ...m, content: m.content + delta }))
        } else if (frame.event === "thinking") {
          const { delta } = payload as Extract<DiscussSseEvent, { event: "thinking" }>["data"]
          patch((m) => ({ ...m, thinkingText: (m.thinkingText ?? "") + delta }))
        } else if (frame.event === "done") {
          const donePayload = payload as Extract<DiscussSseEvent, { event: "done" }>["data"]
          const proposals: Proposal[] = donePayload.proposals
          patch((m) => ({
            ...m,
            content: donePayload.message,
            toolCallSummary: donePayload.toolCallSummary,
            proposals,
            // Absent when the turn wasn't persisted (refunded); the cards still
            // work, their decisions just have nowhere to be remembered.
            serverId: donePayload.messageId,
            proposalStates: Object.fromEntries(proposals.map((p) => [p.id, "pending" as const])),
          }))
        } else if (frame.event === "error") {
          streamError = (payload as Extract<DiscussSseEvent, { event: "error" }>["data"]).message
        }
      }
    }

    if (streamError) {
      dropEmptyAssistant(assistantId)
      aiMessages.value = [
        ...aiMessages.value,
        {
          id: makeMessageId(),
          role: "system",
          content: streamError,
          timestamp: Date.now(),
        },
      ]
    }
  } catch (e: unknown) {
    // User cancelled — keep whatever already streamed, add no error line.
    if (controller.signal.aborted) {
      dropEmptyAssistant(assistantId)
      return
    }
    dropEmptyAssistant(assistantId)
    if (!streamOpened) {
      // Nothing was sent, so the words go back in the box rather than staying in
      // the chat as a message that never got through.
      aiMessages.value = aiMessages.value.filter((m) => m.id !== userMsg.id)
      if (!aiInput.value) aiInput.value = text
    }
    aiMessages.value = [
      ...aiMessages.value,
      {
        id: makeMessageId(),
        role: "system",
        content:
          e instanceof TypeError && !streamOpened
            ? "Couldn't reach the planner. Check your connection and try again."
            : e instanceof Error
              ? e.message
              : "AI failed",
        timestamp: Date.now(),
      },
    ]
  } finally {
    aiChatLoading.value = false
    await refreshAiUsage()
  }
}

/**
 * Remove the streaming placeholder if it never received anything. An empty
 * assistant bubble renders as a blank row and is dead weight in the history.
 */
function dropEmptyAssistant(id: string) {
  aiMessages.value = aiMessages.value.filter(
    (m) => m.id !== id || m.content.trim().length > 0 || (m.proposals?.length ?? 0) > 0,
  )
}

function handleAiCancel() {
  aiAbort?.abort()
  aiChatLoading.value = false
}

function setProposalState(
  messageId: string,
  proposalId: string,
  state: "pending" | "applying" | "applied" | "dismissed",
) {
  aiMessages.value = aiMessages.value.map((m) => {
    if (m.id !== messageId) return m
    return {
      ...m,
      proposalStates: { ...m.proposalStates, [proposalId]: state },
    }
  })
}

/** The persisted transcript row behind a dock message, if it has one. */
function serverMessageId(messageId: string): string | undefined {
  return aiMessages.value.find((m) => m.id === messageId)?.serverId
}

/**
 * Mark a proposal undoable for the rest of THIS page's life.
 *
 * Undo posts a snapshot that `useDayUndo` keeps in memory, so the offer is
 * exactly as durable as this page: a reload leaves the Applied stamp (which is
 * persisted) with no Undo beside it, and the dock says why instead of showing
 * a button that would do nothing.
 */
function markProposalUndoable(messageId: string, proposalId: string) {
  aiMessages.value = aiMessages.value.map((m) =>
    m.id === messageId
      ? { ...m, proposalUndoable: { ...m.proposalUndoable, [proposalId]: true } }
      : m,
  )
}

/**
 * A day keeps one Undo, for its latest change. Earlier applied cards say the day
 * has changed instead of offering an Undo that would revert something else.
 */
function lapseAppliedCards(dayId: string, exceptIds: string[] = []) {
  aiMessages.value = aiMessages.value.map((m) => {
    const lapsed = (m.proposals ?? []).filter(
      (p) =>
        p.dayId === dayId && m.proposalStates?.[p.id] === "applied" && !exceptIds.includes(p.id),
    )
    if (lapsed.length === 0) return m
    return {
      ...m,
      proposalSuperseded: {
        ...m.proposalSuperseded,
        ...Object.fromEntries(lapsed.map((p) => [p.id, true])),
      },
    }
  })
}

/**
 * Persist a dismissal. Applies are recorded by the apply route itself, which is
 * the only place that can read the day version the decision is watermarked
 * with. Failure is swallowed on purpose: the card is already hidden locally and
 * a toast about bookkeeping would be noise — the cost is that it comes back
 * pending after a reload.
 */
async function persistDismissal(messageId: string, proposalId: string) {
  const serverId = serverMessageId(messageId)
  if (!serverId) return
  try {
    await $fetch(`/api/trips/${tripId}/chat/proposal-state`, {
      method: "POST",
      body: { messageId: serverId, proposalId, state: "dismissed" },
    })
  } catch {
    /* ignore */
  }
}

function friendlyApplyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : ""
  if (/409/.test(msg))
    return "That change no longer fits the day — it may have changed since. Refresh and try again."
  if (/422/.test(msg)) return "Couldn't find that place on Google Maps."
  return "Couldn't apply that change. Please try again."
}

async function applyOneProposal(
  messageId: string,
  proposal: Proposal,
): Promise<{ ok: boolean; message?: string; error?: string; enrichmentFailures: number }> {
  const day = trip.value?.days.find((d) => d.id === proposal.dayId)
  const before = day && captureDay(day)
  setProposalState(messageId, proposal.id, "applying")
  try {
    const result = await $fetch<{
      message?: string
      enrichmentFailures?: number
      dayContent: string | null
    }>(`/api/trips/${tripId}/proposals/apply`, {
      method: "POST",
      // The route records the apply against this row — including the day's
      // new version, which it reads server-side — so the Applied stamp
      // survives a reload and Undo can tell "nothing changed since" from
      // "someone edited this day after you applied".
      body: { proposal, chatMessageId: serverMessageId(messageId) },
    })
    setProposalState(messageId, proposal.id, "applied")
    if (before) {
      rememberDay(proposal.dayId, before, result.dayContent)
      markProposalUndoable(messageId, proposal.id)
    }
    return {
      ok: true as const,
      message: result.message,
      enrichmentFailures: result.enrichmentFailures ?? 0,
    }
  } catch (e: unknown) {
    setProposalState(messageId, proposal.id, "pending")
    return { ok: false as const, error: friendlyApplyError(e), enrichmentFailures: 0 }
  }
}

/** Names of the stops a removal would still remove. */
function removalStops(proposals: Proposal[]) {
  const ids = new Set(
    proposals.flatMap((p) => (p.kind === "remove-activities" ? p.payload.activityIds : [])),
  )
  return (trip.value?.days ?? []).flatMap((d) => d.activities).filter((a) => ids.has(a.id))
}

/** The confirm text for a removal, or null when nothing would be removed. */
async function removalWarning(proposals: Proposal[]): Promise<string | null> {
  const stops = removalStops(proposals)
  if (stops.length === 0) return null
  const impact = await $fetch<RemovalImpact>(`/api/trips/${tripId}/activities/removal-impact`, {
    query: { ids: stops.map((s) => s.id).join(",") },
  }).catch(() => null)
  return removalConfirmText(
    stops.map((s) => s.name),
    impact,
  )
}

async function handleAiApplyProposal(messageId: string, proposal: Proposal) {
  const warning = await removalWarning([proposal])
  if (warning) {
    const removing = removalStops([proposal]).length
    const ok = await confirm({
      title: removing === 1 ? "Remove this stop?" : `Remove ${removing} stops?`,
      message: warning,
      confirmText: "Remove",
      destructive: true,
    })
    if (!ok) return
  }
  const res = await applyOneProposal(messageId, proposal)
  if (res.error) toastError(res.error)
  await refresh()
  if (res.ok) {
    lapseAppliedCards(proposal.dayId, [proposal.id])
    // Take the user to the day that changed — a proposal can target a day
    // other than the one on screen, so otherwise the apply looks like a no-op.
    if (proposal.dayId !== activeDayId.value) activeDayId.value = proposal.dayId
    const dayLabel = dayLabels.value[proposal.dayId] ?? "the day"
    toastWithAction(
      res.enrichmentFailures > 0
        ? (res.message ?? "Some places couldn't be located.")
        : `${appliedProposalText(proposal, dayLabel)}.`,
      { label: "Undo", onClick: () => handleAiUndo(proposal.dayId) },
    )
  }
}

async function handleAiApplyGroup(messageId: string, proposals: Proposal[]) {
  // The dock filters out cards a later edit has superseded, so a group can
  // arrive empty. Nothing to confirm and nothing to apply.
  if (proposals.length === 0) return
  const dayIds = [...new Set(proposals.map((p) => p.dayId))]
  const warning = await removalWarning(proposals)
  if (dayIds.length >= 3 || warning) {
    const ok = await confirm({
      title: "Apply all changes?",
      message: `${proposals.length} changes across ${dayIds.length === 1 ? "1 day" : `${dayIds.length} days`}. ${warning ?? "You can undo this."}`,
      confirmText: "Apply all",
      destructive: warning !== null,
    })
    if (!ok) return
  }
  let applied = 0
  let locateFailures = 0
  const errors: string[] = []
  const changedDayIds = new Set<string>()
  for (const p of proposals) {
    const res = await applyOneProposal(messageId, p)
    if (res.ok) {
      applied++
      changedDayIds.add(p.dayId)
    }
    if (res.error) errors.push(res.error)
    locateFailures += res.enrichmentFailures
  }
  await refresh()
  const changedDays = [...changedDayIds]
  const groupIds = proposals.map((p) => p.id)
  changedDays.forEach((dayId) => lapseAppliedCards(dayId, groupIds))
  // If the day on screen wasn't one that changed, jump to a changed day so
  // the additions are actually visible instead of looking like nothing happened.
  if (changedDays.length && !changedDays.includes(activeDayId.value ?? "")) {
    activeDayId.value = changedDays[0]!
  }
  const summary = groupApplyText({
    applied,
    total: proposals.length,
    dayNames: changedDays.map((d) => dayLabels.value[d] ?? "a day").join(", "),
    unlocated: locateFailures,
    errors,
  })
  if (applied === 0) {
    toastError(summary)
    return
  }
  toastWithAction(
    summary,
    { label: "Undo all", onClick: () => changedDays.forEach((d) => handleAiUndo(d)) },
    applied === proposals.length ? "success" : "info",
  )
}

function handleAiDismissGroup(messageId: string, proposalIds: string[]) {
  proposalIds.forEach((id) => handleAiDismissProposal(messageId, id))
}

function handleAiDismissProposal(messageId: string, proposalId: string) {
  setProposalState(messageId, proposalId, "dismissed")
  void persistDismissal(messageId, proposalId)
}

async function handleReordered(dayId: string, outOfOrder: boolean) {
  await refresh()
  if (!outOfOrder) return
  toastWithAction("Order saved. Times are now out of order.", {
    label: "Update times",
    onClick: () => handleUpdateTimes(dayId),
  })
}

async function handleUpdateTimes(dayId: string) {
  const day = trip.value?.days.find((d) => d.id === dayId)
  if (!day) return
  const before = captureDay(day)
  try {
    const { dayContent } = await $fetch<{ dayContent: string | null }>(
      `/api/trips/${tripId}/days/${dayId}/reorder`,
      {
        method: "PUT",
        body: { activityIds: day.activities.map((a) => a.id), updateTimes: true },
      },
    )
    rememberDay(dayId, before, dayContent)
    lapseAppliedCards(dayId)
    await refresh()
    toastWithAction("Times updated.", { label: "Undo", onClick: () => handleAiUndo(dayId) })
  } catch {
    toastError("Couldn't update the times. Please try again.")
  }
}

async function handleAiUndo(dayId: string) {
  try {
    const outcome = await restoreDay(dayId)
    if (outcome === "restored") {
      await refresh()
      toastSuccess("Reverted.")
    } else if (outcome === "changed") {
      lapseAppliedCards(dayId)
      await refresh()
      toastInfo(
        `${dayLabels.value[dayId] ?? "That day"} has changed since, so nothing was undone. Your later edits are safe.`,
      )
    } else {
      // No snapshot for this day in this page's memory. The dock only offers
      // Undo where one exists, so reaching here means the offer and the store
      // disagreed — say so rather than no-op silently.
      toastError("Undo is only available until you leave the page.")
    }
  } catch {
    toastError("Couldn't undo. Please try again.")
  }
}

async function handleQuickFillGaps() {
  if (!activeDay.value) return
  const dayId = activeDay.value.id
  aiMutating.value = true
  let content: string
  try {
    const data = await $fetch<{ message: string; addedIds: string[] }>(
      `/api/trips/${tripId}/days/${dayId}/ai`,
      {
        method: "POST",
        body: {
          prompt: "Fill the gaps in this day",
          intent: "fill_gaps",
          thinking: thinkingEnabled.value,
        },
      },
    )
    content = data.message
    await refresh()
    if (data.addedIds.length > 0) {
      toastWithAction(content, { label: "Undo", onClick: () => undoFill(data.addedIds) })
    } else {
      toastInfo(content)
    }
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    content = humanMessage(err.data?.message, "Couldn't fill this day. Please try again.")
    toastError(content)
  } finally {
    aiMutating.value = false
    await refreshAiUsage()
  }
  aiMessages.value = [
    ...aiMessages.value,
    { id: makeMessageId(), role: "system", content, timestamp: Date.now() },
  ]
}

/** Removes exactly the stops the AI added. Everything else on the plan stays as it is now. */
async function removeAddedStops(activityIds: string[]): Promise<boolean> {
  try {
    await $fetch(`/api/trips/${tripId}/activities/remove-added`, {
      method: "POST",
      body: { activityIds },
    })
    await refresh()
    return true
  } catch {
    toastError("Couldn't undo. Please try again.")
    return false
  }
}

async function undoFill(activityIds: string[]) {
  if (await removeAddedStops(activityIds)) toastSuccess("Added stops removed.")
}

const undoingGenerated = ref(false)

async function handleUndoGenerated() {
  undoingGenerated.value = true
  try {
    if (!(await removeAddedStops(generatedStops.value.ids))) return
    clearGeneratedStops()
    toastSuccess("Generated stops removed.")
    // The stops are already gone, so a run that can't be closed isn't a failed undo.
    await discardGenerationRun().catch(() => {})
  } finally {
    undoingGenerated.value = false
  }
}

// "Optimize route" is a canned chat turn, not a separate one-click mutation, so
// it gets the discuss agent's full route logic: it reorders when that helps,
// and when a stop is stranded far from where the traveler sleeps (which no
// reordering can fix) it presents the real options and lets them choose —
// exactly what typing the request in the chat would do. Changes arrive as
// proposals the traveler applies, so there's one behaviour, not two.
async function handleQuickOptimizeRoute() {
  if (!activeDay.value || aiChatLoading.value) return
  await handleAiSubmit(
    "Optimize the route for this day — reorder the stops to minimise travel time and remove any back-and-forth. If a stop is stranded far from where I sleep tonight, lay out my options instead of forcing it.",
  )
}

async function handleGenerateFullItinerary() {
  aiMutating.value = true
  const say = (content: string) => {
    aiMessages.value = [
      ...aiMessages.value,
      { id: makeMessageId(), role: "system", content, timestamp: Date.now() },
    ]
  }
  try {
    const didRun = await runFullItinerary(sortedDays.value, aiUsage.value?.remaining ?? undefined)
    if (generateErrorMessage.value) toastError(generateErrorMessage.value)
    if (!didRun) return

    if (generateNoticeMessage.value) say(generateNoticeMessage.value)
    say(generateErrorMessage.value || "Generated full itinerary.")
  } catch {
    const message = "Couldn't finish generating. Please try again."
    say(message)
    toastError(message)
  } finally {
    // Days are saved one by one, so a run that stopped early still changed the plan.
    if (generatedStops.value.ids.length > 0) await refresh()
    aiMutating.value = false
    await refreshAiUsage()
  }
}

function handleAiClose() {
  // Just collapse the dock — keep the conversation in memory for when it reopens.
}

// Clear the AI thread (and any pending proposals) when the trip changes.
watch(
  () => route.params.id,
  () => {
    aiMessages.value = []
  },
)

async function handleAiClear() {
  const hasPending = aiMessages.value.some((m) =>
    Object.values(m.proposalStates ?? {}).includes("pending"),
  )
  if (hasPending) {
    const ok = await confirm({
      title: "Clear conversation?",
      message: "Unapplied suggestions will be lost.",
      confirmText: "Clear",
    })
    if (!ok) return
  }
  aiMessages.value = []
  aiInput.value = ""
  try {
    // Clear the stored thread too, otherwise the conversation reappears on the
    // next refresh and "Clear" is purely cosmetic.
    await $fetch(`/api/trips/${tripId}/chat`, { method: "DELETE" })
    await refreshChatHistory()
  } catch {
    toastError("Cleared here, but couldn't clear the saved history. It may come back on refresh.")
  }
}

// The day id travels with the event: by the time a blur fires, the open day
// may already be a different one.
async function handleUpdateDayNotes(dayId: string, notes: string | null) {
  try {
    await $fetch(`/api/trips/${tripId}/days/${dayId}/notes`, {
      method: "PUT",
      body: { notes },
    })
    // Keep the page's copy current, or reopening the day shows the old note
    // and the next blur saves it back.
    editDay(dayId, () => ({ notes }))
    // Sending a held delete starts a refresh that may predate this save.
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to update day notes:", e)
    toastError("Could not save the day notes. Please try again.")
  }
}

const tripRole = computed(() => trip.value?._role ?? "owner")
const isViewer = computed(() => tripRole.value === "viewer")

const activeDayHasActivities = computed(() => (activeDay.value?.activities.length ?? 0) > 0)

const editingDayId = ref("")
const editFocusTime = ref(false)

function handleEditActivity(activity: TripActivity, focusTime = false) {
  editingActivity.value = activity
  editingDayId.value = findDayForActivity(activity.id) ?? ""
  editFocusTime.value = focusTime
  editModalOpen.value = true
}

async function handleSaveActivity(edit: {
  changes: Partial<TripActivity>
  toDayId: string | null
}) {
  const activity = editingActivity.value
  if (!activity) return
  const fromDayId = editingDayId.value

  savingActivity.value = true
  try {
    if (Object.keys(edit.changes).length > 0) {
      await $fetch(`/api/trips/${tripId}/activities/${activity.id}`, {
        method: "PUT",
        body: edit.changes,
      })
    }
  } catch (e: unknown) {
    console.error("Failed to update activity:", e)
    savingActivity.value = false
    // The sheet stays open with everything they typed.
    toastError("Could not save your changes. Please try again.")
    return
  }
  editModalOpen.value = false
  savingActivity.value = false

  if (edit.toDayId) {
    await handleMoveActivity({ ...activity, ...edit.changes }, edit.toDayId)
    return
  }
  await refresh()
  const stops = trip.value?.days.find((d) => d.id === fromDayId)?.activities ?? []
  if ("suggestedTime" in edit.changes && timesOutOfOrder(stops)) {
    toastWithAction("Saved. The day is now out of time order.", {
      label: "Move it into place",
      onClick: () => handleMoveIntoPlace(activity.id, fromDayId),
    })
  } else {
    toastSuccess("Saved.")
  }
}

/** Without an index the server slots the stop in by its time. */
function moveStop(activityId: string, itineraryDayId: string, index?: number) {
  return $fetch<{ fromDayId: string; fromIndex: number; toDayId: string }>(
    `/api/trips/${tripId}/activities/${activityId}/move`,
    { method: "POST", body: { itineraryDayId, index } },
  )
}

function dayName(dayId: string): string {
  const day = sortedDays.value.find((d) => d.id === dayId)
  return day ? dayLabel(day.date) : "that day"
}

async function handleMoveActivity(activity: TripActivity, toDayId: string) {
  const fromDayId = findDayForActivity(activity.id)
  if (!fromDayId) return
  editDay(fromDayId, (day) => ({
    activities: day.activities.filter((a) => a.id !== activity.id),
  }))
  try {
    const moved = await moveStop(activity.id, toDayId)
    await refresh()
    toastWithAction(`Moved ${activity.name} to ${dayName(toDayId)}.`, {
      label: "Undo",
      onClick: () => undoMove(activity, moved.fromDayId, moved.fromIndex),
    })
  } catch (e: unknown) {
    await refresh()
    toastError(`Could not move ${activity.name}. ${moveProblem(e)}`)
  }
}

function moveProblem(e: unknown): string {
  const status = (e as { statusCode?: number } | null)?.statusCode
  if (status === 400) return "That day already has 30 stops, which is the most a day can hold."
  if (status === 404 || status === 409) return "Someone else just moved or deleted it."
  return "It's still where it was. Please try again."
}

async function undoMove(activity: TripActivity, dayId: string, index: number) {
  try {
    await moveStop(activity.id, dayId, index)
    toastSuccess(`${activity.name} is back on ${dayName(dayId)}.`)
  } catch (e: unknown) {
    toastError(`Could not move ${activity.name} back. ${moveProblem(e)}`)
  }
  await refresh()
}

async function handleMoveIntoPlace(activityId: string, dayId: string) {
  try {
    await moveStop(activityId, dayId)
  } catch (e: unknown) {
    toastError(`Could not move it. ${moveProblem(e)}`)
  }
  await refresh()
}

async function handleShiftActivity(activity: TripActivity, dayId: string, toIndex: number) {
  editDay(dayId, (day) => ({
    activities: day.activities.filter((a) => a.id !== activity.id).toSpliced(toIndex, 0, activity),
  }))
  await nextTick()
  // Moving the card drops focus; keep it so the stop can be moved again.
  document.querySelector<HTMLElement>(`#activity-${activity.id} [aria-haspopup="menu"]`)?.focus()
  try {
    await moveStop(activity.id, dayId, toIndex)
    const stops = trip.value?.days.find((d) => d.id === dayId)?.activities ?? []
    await handleReordered(dayId, timesOutOfOrder(stops))
  } catch (e: unknown) {
    await refresh()
    toastError(`Could not move ${activity.name}. ${moveProblem(e)}`)
  }
}

function handleDeleteActivity(activity: TripActivity) {
  let toastId = -1
  // Held first: it sends any earlier delete, whose toast then goes away.
  holdDelete({
    tripId,
    activityId: activity.id,
    onSent: () => dismissToast(toastId),
    onSettled: () => refresh(),
    onError: async () => {
      await refresh()
      // The server can fail after the row is gone. Only say so if the stop is back.
      if (allActivities.value.some((a) => a.id === activity.id)) {
        toastError(`Could not delete ${activity.name}. It's back on your plan.`)
      }
    },
  })
  toastId = toastWithAction(
    `Deleted ${activity.name}.`,
    { label: "Undo", onClick: () => undoDelete(activity.id) },
    "success",
    UNDO_MS,
  )
}

function handleActivityClick(activity: TripActivity) {
  highlightedActivityId.value = activity.id
  // Below lg the map is not beside the list, so a tap there would seem to do nothing.
  const mapBesideList = window.matchMedia("(min-width: 1024px)").matches
  if (!mapBesideList && !isViewer.value && !aiMutating.value) {
    handleEditActivity(activity)
    return
  }
  if (tripMapRef.value && activity.lat && activity.lng) {
    tripMapRef.value.centerOnActivity(activity)
  }
}

function handleAccommodationFocus(point: { lat: number; lng: number }) {
  if (tripMapRef.value) {
    tripMapRef.value.centerOnPoint(point)
  }
}

function handleMarkerClick(activity: TripActivity) {
  highlightedActivityId.value = activity.id

  const el = document.getElementById(`activity-${activity.id}`)
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" })
  }
}

function handleAddActivity(dayId: string) {
  const day = sortedDays.value.find((d) => d.id === dayId)
  addActivityModal.value = {
    open: true,
    dayId,
    dayNumber: day?.dayNumber ?? 1,
  }
}

function handleActivityAdded(payload: {
  activity: TripActivity
  segments: TripDay["travelSegments"]
  dayId: string
}) {
  editDay(payload.dayId, (day) => ({
    activities: [...day.activities.filter((a) => a.id !== payload.activity.id), payload.activity],
    travelSegments: payload.segments,
  }))
  // Sending a held delete starts a refresh that may predate this save.
  void refresh()
}

const showMoreMenu = ref(false)
const showShareMenu = ref(false)

function handleTripUpdated(updated: unknown) {
  if (!updated) return
  // Server returns the same shape as GET /api/trips/[id] minus the _role field.
  // Preserve the current _role from the existing trip.value.
  const role = trip.value?._role
  trip.value = { ...(updated as TripResponse), _role: role ?? "owner" }
}

// Close menus on click outside
if (import.meta.client) {
  document.addEventListener("click", (e) => {
    const target = e.target as HTMLElement
    if (showMoreMenu.value && !target.closest(".relative")) {
      showMoreMenu.value = false
    }
    if ((showShareMenu.value || showShareChoice.value) && !target.closest(".relative")) {
      showShareMenu.value = false
      showShareChoice.value = false
    }
  })
}

const shareLoading = ref(false)
const shareCopied = ref(false)

const dayjs = useDayjs()
/** An expired link no longer opens, so the owner sees "not shared" and can mint a new one. */
const shareActive = computed(() =>
  isShareActive(trip.value?.shareToken, trip.value?.shareExpiresAt),
)
const shareExpiryLabel = computed(() => {
  const expiresAt = trip.value?.shareExpiresAt
  if (!shareActive.value) return ""
  return expiresAt
    ? `Link expires ${dayjs(expiresAt).format("MMM D, YYYY")}`
    : "Link works until you revoke it"
})

const showShareChoice = ref(false)
const shareUrl = computed(() =>
  import.meta.client && shareActive.value && trip.value?.shareToken
    ? `${window.location.origin}/shared/${trip.value.shareToken}`
    : "",
)
/** Set when the browser refuses to copy, so the menu shows the link itself. */
const shareCopyBlocked = ref("")
watch(showShareMenu, (open) => {
  if (!open) shareCopyBlocked.value = ""
})

async function handleToggleShare(expiry: "30d" | "never" = "30d") {
  shareLoading.value = true
  showShareChoice.value = false
  const wasActive = shareActive.value
  let createdToken: string | null = null
  try {
    let result = await $fetch(`/api/trips/${tripId}/share`, { method: "POST", body: { expiry } })
    // The endpoint toggles on the stored token. If that token had expired, the
    // first call only cleared it; the owner asked for a working link, so ask again.
    if (!wasActive && !result.shared) {
      result = await $fetch(`/api/trips/${tripId}/share`, { method: "POST", body: { expiry } })
    }
    if (result.shared) createdToken = result.shareToken ?? null
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to toggle share:", e)
    toastError("Could not update the share link. Please try again.")
    return
  } finally {
    shareLoading.value = false
  }
  if (createdToken) {
    await copyShareLink("Link created, but your browser blocked copying. Copy it here:")
  }
}

async function copyShareLink(blockedMessage: string) {
  if (!shareUrl.value) return
  if (!(await copyText(shareUrl.value))) {
    shareCopyBlocked.value = blockedMessage
    showShareMenu.value = true
    return
  }
  showShareMenu.value = false
  toastSuccess("Link copied.")
  shareCopied.value = true
  setTimeout(() => {
    shareCopied.value = false
  }, 2000)
}

async function handleIdeasRefresh() {
  await refreshIdeas()
  await refresh()
}

function findDayForActivity(activityId: string): string | null {
  if (!trip.value?.days) return null
  for (const day of trip.value.days) {
    if (day.activities.some((a) => a.id === activityId)) {
      return day.id
    }
  }
  return null
}
</script>

<template>
  <div>
    <!-- First load only. Swapping the page out on a refresh would drop half-typed
         text and the result of any save still running in it. -->
    <SkeletonTripDetail v-if="!trip && status === 'pending'" />

    <!-- Not found -->
    <div v-else-if="!trip" class="py-24 text-center">
      <p class="text-sand-600">Trip not found.</p>
      <NuxtLink
        to="/dashboard"
        class="mt-4 inline-block text-sm font-medium text-terra-600 underline decoration-terra-300 transition hover:text-terra-700"
      >
        Back to dashboard
      </NuxtLink>
    </div>

    <!-- Trip detail -->
    <!-- `data-dock-page-content`: below 768px, while the AI dock's full-screen
         layer is open, this wrapper is taken out of layout (`height: 0;
         overflow: hidden` — see the global block in AiDock.vue) so the document
         is exactly one viewport tall. Without that cap iOS's "scroll the
         focused input into view" has thousands of pixels of trip page to travel
         through and overshoots, parking the composer well above the keyboard.
         Out of LAYOUT only: everything in here stays mounted and keeps its
         state, and the scroll offset is restored when the dock closes. -->
    <div v-else data-dock-page-content>
      <!-- Header -->
      <!-- items-center, not items-start: the back button is a 44px touch target
           and the title only ~32px tall, so aligning their tops left the arrow
           sitting visibly low against the title. The optional destination
           prompt moved below the row so it cannot reintroduce the offset. -->
      <div class="flex items-center justify-between gap-3">
        <div class="flex min-w-0 flex-1 items-center gap-1">
          <NuxtLink
            to="/dashboard"
            aria-label="Back to dashboard"
            class="-ml-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-sand-400 transition hover:bg-sand-100 hover:text-sand-700"
          >
            <Icon name="lucide:arrow-left" class="h-5 w-5" />
          </NuxtLink>
          <div class="min-w-0">
            <h1 class="truncate font-display text-2xl text-sand-900 sm:text-3xl">
              {{ tripDisplayName }}
            </h1>
            <p v-if="trip?.copiedFromShared" class="text-sm text-sand-500">
              Copied from a shared trip
            </p>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-0.5">
          <button
            v-if="!isViewer"
            type="button"
            class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-500 transition hover:bg-sand-100 hover:text-sand-800 focus-ring"
            title="Trip settings"
            aria-label="Trip settings"
            @click="showSettingsSheet ? (showSettingsSheet = false) : openSettings()"
          >
            <Icon name="lucide:sliders-horizontal" class="h-4 w-4" />
          </button>

          <template v-if="tripRole === 'owner'">
            <div v-if="!shareActive" class="relative">
              <button
                type="button"
                :disabled="shareLoading"
                class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-500 transition hover:bg-sand-100 hover:text-sand-800 disabled:opacity-50 focus-ring"
                title="Share a link"
                aria-label="Share a link"
                aria-haspopup="menu"
                :aria-expanded="showShareChoice"
                @click="showShareChoice = !showShareChoice"
              >
                <Icon
                  :name="shareLoading ? 'lucide:loader' : 'lucide:share-2'"
                  class="h-4 w-4"
                  :class="{ 'animate-spin': shareLoading }"
                />
              </button>
              <div
                v-if="showShareChoice"
                role="menu"
                class="absolute right-0 top-full z-20 mt-1 w-64 rounded-xl border border-sand-200 bg-white py-1 shadow-lg"
              >
                <p class="border-b border-sand-100 px-3 pb-2 pt-1.5 text-sm text-sand-600">
                  Anyone with the link can view and copy this trip. Notes, costs, hotels and
                  bookings stay private.
                </p>
                <button
                  type="button"
                  role="menuitem"
                  class="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-sand-700 hover:bg-sand-50"
                  @click="handleToggleShare('30d')"
                >
                  <Icon name="lucide:clock" class="h-4 w-4 text-sand-400" />
                  Share for 30 days
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-sand-700 hover:bg-sand-50"
                  @click="handleToggleShare('never')"
                >
                  <Icon name="lucide:infinity" class="h-4 w-4 text-sand-400" />
                  Share until I revoke it
                </button>
              </div>
            </div>
            <div v-else class="relative">
              <button
                type="button"
                class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ocean-600 transition hover:bg-ocean-50 focus-ring"
                :title="shareCopied ? 'Copied!' : 'Share options'"
                :aria-label="shareCopied ? 'Share link copied' : 'Share options'"
                aria-haspopup="menu"
                :aria-expanded="showShareMenu"
                @click="showShareMenu = !showShareMenu"
              >
                <Icon :name="shareCopied ? 'lucide:check' : 'lucide:link'" class="h-4 w-4" />
              </button>
              <Transition
                enter-active-class="duration-150 ease-out"
                enter-from-class="opacity-0 scale-95"
                enter-to-class="opacity-100 scale-100"
                leave-active-class="duration-100 ease-in"
                leave-from-class="opacity-100 scale-100"
                leave-to-class="opacity-0 scale-95"
              >
                <div
                  v-if="showShareMenu"
                  class="absolute right-0 top-full z-20 mt-1 w-64 rounded-xl border border-sand-200 bg-white py-1 shadow-lg"
                >
                  <p
                    v-if="shareExpiryLabel"
                    class="border-b border-sand-100 px-3 pb-2 pt-1.5 text-sm text-sand-500"
                  >
                    {{ shareExpiryLabel }}
                  </p>
                  <div v-if="shareCopyBlocked" class="border-b border-sand-100 px-3 py-2">
                    <label for="share-link" class="block text-sm text-sand-700">
                      {{ shareCopyBlocked }}
                    </label>
                    <input
                      id="share-link"
                      type="text"
                      readonly
                      :value="shareUrl"
                      class="mt-2 min-h-11 w-full rounded-lg border border-sand-200 bg-sand-50 px-3 text-base text-sand-900 focus-ring"
                      @focus="($event.target as HTMLInputElement).select()"
                    />
                  </div>
                  <button
                    type="button"
                    class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-sand-700 hover:bg-sand-50"
                    @click="copyShareLink('Your browser blocked copying. Copy it here:')"
                  >
                    <Icon name="lucide:copy" class="h-4 w-4 text-sand-400" />
                    Copy link
                  </button>
                  <button
                    type="button"
                    class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50"
                    @click="
                      () => {
                        handleToggleShare()
                        showShareMenu = false
                      }
                    "
                  >
                    <Icon name="lucide:link-2-off" class="h-4 w-4" />
                    Revoke link
                  </button>
                </div>
              </Transition>
            </div>
          </template>

          <div class="relative">
            <button
              type="button"
              class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-500 transition hover:bg-sand-100 hover:text-sand-800 focus-ring"
              title="More options"
              aria-label="More options"
              aria-haspopup="menu"
              :aria-expanded="showMoreMenu"
              @click="showMoreMenu = !showMoreMenu"
            >
              <Icon name="lucide:more-horizontal" class="h-4 w-4" />
            </button>
            <Transition
              enter-active-class="duration-150 ease-out"
              enter-from-class="opacity-0 scale-95"
              enter-to-class="opacity-100 scale-100"
              leave-active-class="duration-100 ease-in"
              leave-from-class="opacity-100 scale-100"
              leave-to-class="opacity-0 scale-95"
            >
              <div
                v-if="showMoreMenu"
                class="absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-sand-200 bg-white py-1 shadow-lg"
              >
                <button
                  type="button"
                  class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-sand-700 hover:bg-sand-50"
                  @click="
                    () => {
                      handleExportKml()
                      showMoreMenu = false
                    }
                  "
                >
                  <Icon name="lucide:map" class="h-4 w-4 text-sand-400" />
                  Export KML
                </button>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-sand-700 hover:bg-sand-50"
                  @click="
                    () => {
                      handleExportPdf()
                      showMoreMenu = false
                    }
                  "
                >
                  <Icon name="lucide:file-down" class="h-4 w-4 text-sand-400" />
                  Export PDF
                </button>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <button
        v-if="!trip.countryCode && !isViewer"
        type="button"
        class="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-sand-200 bg-white px-2.5 text-xs font-medium text-sand-700 transition hover:bg-sand-50"
        @click="openSettings('country')"
      >
        <Icon name="lucide:map-pin" class="h-3.5 w-3.5 text-red-600" />
        Set a destination
      </button>

      <!-- Tabs. Tighter on mobile: mt-6 left a conspicuous band of dead space
           between the title and the tab row on a phone. -->
      <div class="mt-3 sm:mt-6">
        <TripDetailTabs v-model="activeTab" />
      </div>

      <!-- Itinerary tab -->
      <!-- Overview tab -->
      <div v-if="activeTab === 'overview'" class="mt-6">
        <TripOverview
          :trip="trip"
          :trip-id="tripId"
          :sorted-days="sortedDays"
          :summary="expenseSummary ?? null"
          :currency-code="trip.currencyCode ?? 'USD'"
          :airports="tripAirports"
          @navigate-to-day="handleNavigateToDay"
          @refreshed="refresh"
        />
      </div>

      <div v-else-if="activeTab === 'itinerary'" class="mt-3 sm:mt-6">
        <!-- Day strip + controls in one band -->
        <div class="flex items-center gap-2 sm:gap-3">
          <ClientOnly>
            <div
              ref="dayStripRef"
              class="-mx-1 min-w-0 flex-1 overflow-x-auto px-1 pb-1 scrollbar-hide"
            >
              <div class="flex min-w-max items-center gap-1">
                <template v-for="(week, weekIdx) in dayWeeks" :key="weekIdx">
                  <div
                    v-if="weekIdx > 0"
                    class="mx-1.5 h-8 w-px shrink-0 bg-sand-200/70 dark:bg-white/10"
                    aria-hidden="true"
                  />
                  <button
                    v-for="day in week"
                    :key="day.id"
                    :data-day-id="day.id"
                    type="button"
                    class="relative flex h-12 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terra-400"
                    :class="
                      day.id === activeDayId
                        ? 'bg-cta text-white shadow-sm'
                        : day.date === todayDate
                          ? 'text-terra-600 hover:bg-sand-100'
                          : 'text-sand-600 hover:bg-sand-100'
                    "
                    @click="activeDayId = day.id"
                  >
                    <NuxtTime
                      class="font-display text-base leading-none tabular-nums"
                      :datetime="day.date + 'T00:00:00Z'"
                      time-zone="UTC"
                      locale="en-US"
                      day="numeric"
                    />
                    <NuxtTime
                      class="text-[9px] font-medium uppercase tracking-[0.12em] opacity-70"
                      :datetime="day.date + 'T00:00:00Z'"
                      time-zone="UTC"
                      locale="en-US"
                      weekday="short"
                    />
                    <span
                      v-if="day.date === todayDate && day.id !== activeDayId"
                      class="absolute bottom-1 h-1 w-1 rounded-full bg-terra-500"
                      aria-hidden="true"
                    />
                  </button>
                </template>
              </div>
            </div>
          </ClientOnly>

          <div class="h-8 w-px shrink-0 bg-sand-200/70 dark:bg-white/10" aria-hidden="true" />

          <div class="flex shrink-0 items-center gap-2 sm:gap-3">
            <!-- Mobile: the four-way segmented control ate ~180px of a 390px
                 row, leaving only about three dates visible. Dates are the
                 primary control here, so on small screens this collapses to a
                 single button that opens the same options with real labels. -->
            <div ref="transportMenuRef" class="relative sm:hidden">
              <button
                type="button"
                :disabled="transportUpdating"
                class="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg bg-sand-100/60 px-2 text-sand-700 transition disabled:opacity-50 focus-ring dark:bg-white/[0.04]"
                aria-haspopup="menu"
                :aria-expanded="showTransportMenu"
                :aria-label="`Travel times: ${activeTransportLabel}. Change mode`"
                @click.stop="showTransportMenu = !showTransportMenu"
              >
                <Icon :name="activeTransportIcon" class="h-4 w-4" />
                <Icon name="lucide:chevron-down" class="h-3 w-3 text-sand-500" />
              </button>
              <Transition
                enter-active-class="duration-150 ease-out"
                enter-from-class="opacity-0 scale-95"
                enter-to-class="opacity-100 scale-100"
                leave-active-class="duration-100 ease-in"
                leave-from-class="opacity-100 scale-100"
                leave-to-class="opacity-0 scale-95"
              >
                <div
                  v-if="showTransportMenu"
                  role="menu"
                  class="absolute right-0 top-full z-30 mt-1 w-44 origin-top-right rounded-xl border border-sand-200 bg-white py-1 shadow-lg"
                >
                  <button
                    v-for="mode in transportModeOptions"
                    :key="mode.value"
                    type="button"
                    role="menuitemradio"
                    :aria-checked="activeTransportMode === mode.value"
                    class="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm transition hover:bg-sand-50 focus-ring"
                    :class="
                      activeTransportMode === mode.value
                        ? 'font-medium text-sand-900'
                        : 'text-sand-700'
                    "
                    @click="
                      () => {
                        handleTransportModeChange(mode.value)
                        showTransportMenu = false
                      }
                    "
                  >
                    <Icon :name="mode.icon" class="h-4 w-4 text-sand-500" />
                    {{ mode.label }}
                    <Icon
                      v-if="activeTransportMode === mode.value"
                      name="lucide:check"
                      class="ml-auto h-3.5 w-3.5 text-terra-500"
                    />
                  </button>
                </div>
              </Transition>
            </div>

            <div
              class="hidden items-center gap-0.5 rounded-lg bg-sand-100/60 p-0.5 sm:flex dark:bg-white/[0.04]"
            >
              <button
                v-for="mode in transportModeOptions"
                :key="mode.value"
                type="button"
                :disabled="transportUpdating"
                :title="`${mode.label} travel time`"
                :aria-label="`Use ${mode.label.toLowerCase()} travel times`"
                :aria-pressed="activeTransportMode === mode.value"
                class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md transition disabled:opacity-50 focus-ring"
                :class="
                  activeTransportMode === mode.value
                    ? 'bg-cta text-white shadow-sm'
                    : 'text-sand-500 hover:bg-sand-200/60 hover:text-sand-700'
                "
                @click="handleTransportModeChange(mode.value)"
              >
                <Icon :name="mode.icon" class="h-3.5 w-3.5" />
              </button>
            </div>

            <a
              v-if="activeDayMapsUrl"
              :href="activeDayMapsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="hidden items-center gap-1.5 text-xs font-medium text-sand-500 transition hover:text-terra-600 md:inline-flex"
              title="Open this day's route in Google Maps"
            >
              <Icon name="lucide:navigation" class="h-3.5 w-3.5" />
              Open in Maps
            </a>
            <a
              v-if="activeDayMapsUrl"
              :href="activeDayMapsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-sand-500 transition hover:bg-sand-100 hover:text-terra-600 md:hidden focus-ring"
              :title="`Open this day's route in Google Maps`"
              :aria-label="`Open this day's route in Google Maps`"
            >
              <Icon name="lucide:navigation" class="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <!-- Active day content -->
        <div v-if="activeDay" class="mt-4">
          <div class="flex flex-col gap-6 lg:flex-row">
            <!-- Left: Ideas + Accommodation + Activities -->
            <div
              class="flex-1 space-y-4 pb-24 lg:max-h-[calc(100dvh-320px)] lg:overflow-y-auto lg:pr-4 lg:pb-6 scrollbar-thin"
            >
              <GeneratedStopsBar
                v-if="generatedStops.ids.length > 0 && !generatingItinerary"
                :stops="generatedStops.ids.length"
                :days="generatedStops.dayIds.length"
                :undoing="undoingGenerated"
                :locked="aiMutating"
                @undo="handleUndoGenerated"
                @keep="clearGeneratedStops"
              />

              <!-- Empty itinerary -->
              <section
                v-if="!hasActivities && !isViewer"
                class="flex flex-col items-start gap-3 rounded-2xl border border-sand-200 bg-white p-5"
              >
                <div>
                  <h2 class="text-sm font-semibold text-sand-900">Nothing planned yet</h2>
                  <p class="mt-1 text-sm text-sand-600">
                    Let the AI plan every day of this trip, then refine it day by day.
                  </p>
                </div>
                <button
                  type="button"
                  :disabled="generatingItinerary || aiMutating"
                  class="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50 focus-ring"
                  @click="handleGenerateFullItinerary"
                >
                  <Icon
                    :name="generatingItinerary ? 'lucide:loader-2' : 'lucide:wand-2'"
                    class="h-4 w-4"
                    :class="{ 'animate-spin': generatingItinerary }"
                  />
                  Generate whole trip
                </button>
              </section>

              <!-- Ideas bucket (hidden for viewers) -->
              <IdeasBucket
                v-if="!isViewer"
                :trip-id="tripId"
                :ideas="ideas ?? []"
                :days="sortedDays.map((d) => ({ id: d.id, dayNumber: d.dayNumber, date: d.date }))"
                :active-day-id="activeDayId"
                @refresh="handleIdeasRefresh"
              />

              <!-- Accommodation (hidden for viewers) -->
              <AccommodationSection
                v-if="!isViewer"
                ref="accommodationSectionRef"
                :trip-id="tripId"
                :day-id="activeDay.id"
                :accommodation-name="activeDay.accommodationName"
                :accommodation-address="activeDay.accommodationAddress"
                :accommodation-lat="activeDay.accommodationLat"
                :accommodation-lng="activeDay.accommodationLng"
                :accommodation-place-id="activeDay.accommodationPlaceId"
                :previous-stay-name="activeDayStartLocation?.name ?? null"
                :arrival-flight="activeDayArrivalFlight"
                :departure-flight="activeDayDepartureFlight"
                @focus-map="handleAccommodationFocus"
                @editing="stayEditorOpen = $event"
                :days="
                  sortedDays.map((d) => ({
                    id: d.id,
                    dayNumber: d.dayNumber,
                    date: d.date,
                    accommodationName: d.accommodationName,
                  }))
                "
                @updated="refresh"
              />

              <!-- Activities for this day. During a mutating AI flow (fill /
                   optimize / generate) the list stays VISIBLE but dims and locks
                   so the user never watches their day go blank mid-rewrite — the
                   map keeps showing the same stops, so the two panels agree. -->
              <div class="relative">
                <div
                  v-if="aiMutating"
                  class="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-sand-900/85 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-sand-50"
                >
                  <Icon name="lucide:loader-2" class="h-3 w-3 animate-spin" />
                  Updating
                </div>
                <div
                  class="transition-opacity duration-200"
                  :class="{ 'pointer-events-none select-none opacity-60': aiMutating }"
                  :aria-busy="aiMutating || undefined"
                >
                  <DaySection
                    :key="activeDay.id"
                    :day="activeDay"
                    :trip-id="tripId"
                    :currency-code="trip?.currencyCode ?? 'USD'"
                    :highlighted-activity-id="highlightedActivityId"
                    :travel-segments="activeDay.travelSegments"
                    :travel-mode="activeTransportMode"
                    :readonly="isViewer || aiMutating"
                    :participants-map="participantsMap ?? undefined"
                    :members="tripMembers?.filter((m) => m.status === 'active')"
                    :days="sortedDays"
                    @edit-activity="handleEditActivity($event)"
                    @edit-activity-time="handleEditActivity($event, true)"
                    @move-activity="handleMoveActivity"
                    @shift-activity="
                      (stop, toIndex) => handleShiftActivity(stop, activeDay!.id, toIndex)
                    "
                    @delete-activity="handleDeleteActivity"
                    @click-activity="handleActivityClick"
                    @add-activity="handleAddActivity"
                    @reordered="handleReordered"
                    @update-notes="handleUpdateDayNotes"
                    @toggle-participant="handleToggleParticipant"
                  />
                </div>
              </div>
            </div>

            <!-- Right: Map -->
            <div class="order-first lg:order-none lg:w-[480px] lg:shrink-0">
              <div
                class="h-[250px] overflow-hidden rounded-2xl shadow-lg sm:h-[300px] lg:sticky lg:top-8 lg:h-[calc(100dvh-320px)]"
              >
                <TripMap
                  ref="tripMapRef"
                  :activities="activeDayActivities"
                  :start-accommodation="activeDayStartLocation"
                  :end-accommodation="activeDayEndAccommodation"
                  :airports="activeDayAirports"
                  :country-code="trip?.countryCode ?? null"
                  @marker-click="handleMarkerClick"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Review tab -->
      <div v-else-if="activeTab === 'review'" class="mt-8 max-w-3xl">
        <ItineraryReviewPanel
          :trip-id="tripId"
          :days="sortedDays"
          initial-scope="trip"
          :initial-day-id="activeDayId ?? undefined"
          :can-edit="!isViewer"
          @fix="handleReviewFix"
        />
      </div>

      <!-- Notes tab -->
      <div v-else-if="activeTab === 'notes'" class="mt-8 space-y-6 max-w-3xl">
        <TripNotesPanel
          :trip-id="tripId"
          :notes="trip.tripNotes ?? null"
          :readonly="isViewer"
          @saved="(notes) => editTrip({ tripNotes: notes })"
        />
        <ChecklistPanel :trip-id="tripId" :readonly="isViewer" />
      </div>

      <!-- Expenses tab -->
      <div v-else-if="activeTab === 'expenses'" class="mt-8 max-w-3xl">
        <ExpenseTracker
          :trip-id="tripId"
          :trip-name="trip.destination"
          :budget="trip.budget ?? null"
          :currency-code="trip.currencyCode ?? 'USD'"
          :members="tripMembers?.filter((m) => m.status === 'active') ?? []"
          :expenses="expensesList"
          :summary="expenseSummary ?? null"
          :activities="allActivities"
          :filters="expenseQuery"
          :filtered-count="expensePage?.filteredCount ?? 0"
          :filtered-total="expensePage?.filteredTotal ?? 0"
          :has-more="expenseCursor !== null"
          :loading-more="loadingMoreExpenses"
          :readonly="isViewer"
          @budget-updated="refresh"
          @expenses-changed="refreshExpenses"
          @update:filters="expenseQuery = $event"
          @load-more="loadMoreExpenses"
          @export-csv="exportExpensesCsv"
        />
      </div>

      <!-- Bookings tab -->
      <div v-else-if="activeTab === 'reservations'" class="mt-8 max-w-3xl">
        <ReservationTracker
          :trip-id="tripId"
          :currency-code="trip.currencyCode ?? 'USD'"
          :readonly="isViewer"
          @edit-in-itinerary="handleEditBookingInItinerary"
          @changed="refreshExpenseSummary"
        />
      </div>

      <!-- Team tab -->
      <div v-else-if="activeTab === 'team'" class="mt-8 max-w-3xl space-y-6">
        <TripMembers
          :trip-id="tripId"
          :current-role="trip?._role ?? 'owner'"
          @changed="logRefreshKey++"
        />
        <TripActivityLog :key="logRefreshKey" :trip-id="tripId" />
      </div>

      <!-- Flights tab -->
      <div v-else-if="activeTab === 'flights'" class="mt-8 max-w-3xl space-y-4">
        <h2 class="font-display text-lg text-sand-900">Flights</h2>

        <LazyFlightGlobe v-if="sortedTripFlights.length > 0" :flights="sortedTripFlights" />

        <!-- Add flight form (auto-links to this trip) -->
        <AddFlightForm :trip-id="tripId" @added="refreshFlights" />

        <div v-if="flightListItems.length" class="space-y-3">
          <template v-for="(item, idx) in flightListItems" :key="idx">
            <FlightCard
              v-if="item.type === 'flight'"
              :flight="item.flight"
              :hide-visa-badge="layoverCoveredFlightIds.has(item.flight.id)"
              @delete="deleteTripFlight"
            />
            <LayoverCard v-else-if="item.type === 'layover'" :layover="item" />
          </template>
        </div>
        <div v-else class="rounded-2xl border border-dashed border-sand-300 p-8 text-center">
          <Icon name="lucide:plane" class="mx-auto h-8 w-8 text-sand-300" />
          <p class="mt-2 text-sm text-sand-500">
            No flights yet. Add a flight above to track it with this trip.
          </p>
        </div>
      </div>
    </div>

    <!-- Trip settings sheet -->
    <TripSettingsSheet
      v-if="trip && !isViewer"
      :open="showSettingsSheet"
      :trip-id="tripId"
      :trip="trip"
      :currency-converting="currencyConverting"
      :focus-field="settingsFocusField"
      @close="showSettingsSheet = false"
      @update-preference="updatePreference"
      @change-currency="handleCurrencyChange"
      @trip-info-saved="handleTripUpdated"
    />

    <Transition
      enter-active-class="transition duration-200"
      enter-from-class="opacity-0 translate-y-1"
      leave-active-class="transition duration-150"
      leave-to-class="opacity-0 translate-y-1"
    >
      <div
        v-if="generatingItinerary"
        class="pointer-events-none fixed left-1/2 top-20 z-[80] -translate-x-1/2 md:top-auto md:bottom-28"
        role="status"
        aria-live="polite"
      >
        <div
          class="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm text-sand-800 shadow-lg ring-1 ring-black/5"
        >
          <span class="size-2 animate-pulse rounded-full bg-terra-500" />
          <span class="truncate max-w-[70vw]">
            Generating {{ generatingDayLabel || `day ${generatingDayIndex + 1}` }}
            <span class="opacity-60"
              >({{ generatingDayIndex + 1 }} of {{ generatingDayTotal }})</span
            >
          </span>
        </div>
      </div>
    </Transition>

    <!-- AI dock -->
    <AiDock
      v-if="trip && activeTab === 'itinerary' && activeDay && !isViewer"
      v-model:input="aiInput"
      :messages="aiMessages"
      :loading="aiLoading"
      :usage-remaining="aiUsage?.remaining ?? null"
      :has-activities="activeDayHasActivities"
      :destination="trip.destination"
      :starters="aiStarters"
      :day-labels="dayLabels"
      :days="trip.days"
      :button-hidden="stayEditorOpen"
      :thinking="thinkingEnabled"
      :thinking-available="aiUsage?.thinkingAvailable ?? false"
      @update:thinking="toggleThinking"
      @submit="handleAiSubmit"
      @apply-proposal="handleAiApplyProposal"
      @dismiss-proposal="handleAiDismissProposal"
      @apply-group="handleAiApplyGroup"
      @dismiss-group="handleAiDismissGroup"
      @undo="handleAiUndo"
      @cancel="handleAiCancel"
      @fill-gaps="handleQuickFillGaps"
      @optimize-route="handleQuickOptimizeRoute"
      @generate-full="handleGenerateFullItinerary"
      @close="handleAiClose"
      @clear="handleAiClear"
    />

    <!-- Edit modal -->
    <LazyEditActivityModal
      :activity="editingActivity"
      :open="editModalOpen"
      :currency-code="trip?.currencyCode ?? 'USD'"
      :day-id="editingDayId"
      :days="sortedDays"
      :focus-time="editFocusTime"
      :saving="savingActivity"
      @save="handleSaveActivity"
      @close="editModalOpen = false"
    />

    <!-- Add activity modal -->
    <LazyAddActivityModal
      :open="addActivityModal.open"
      :trip-id="tripId"
      :day-id="addActivityModal.dayId"
      :day-number="addActivityModal.dayNumber"
      @added="handleActivityAdded"
      @close="addActivityModal.open = false"
    />
  </div>
</template>
