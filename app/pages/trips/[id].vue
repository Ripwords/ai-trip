<script setup lang="ts">
import type { TripActivity, TripDay, TripResponse } from "~/types/trip"
import type { Proposal } from "~/types/proposal"
import type { DismissReason } from "#shared/utils/dismiss-reasons"
import { proposalRowKeys, trimProposal } from "#shared/utils/proposal-rows"
import type { RemovalImpact } from "~/utils/proposal-card"
import type { ReviewFinding } from "~/types/review"
import type { ChatMessage } from "~/components/AiDock.vue"
import { countryByAlpha2 } from "#shared/utils/countries"
import { dayNotesKey } from "#shared/utils/day-notes"
import { parseSseFrames } from "../../utils/sse-parse"
import { flightJourneys, flightsOnDay } from "../../utils/flight-journeys"
import {
  compareFlightsByDeparture,
  isUpcomingFlight,
  type OrderableFlight,
} from "#shared/utils/flight-order"
import { latestDrafts, type DayDraft as WaitingDraft } from "#shared/utils/day-drafts"
import type { DiscussSseEvent } from "#shared/utils/discuss-sse"
import type {
  ArrivedDraft,
  DayDraftResponse,
  KeepResult,
} from "~/composables/useGenerateFullItinerary"
import type { TripExpenseSummary } from "#shared/utils/expense-summary"
import type { ExpenseListParams } from "#shared/utils/expense-list"

definePageMeta({ layout: "app", compactHeader: true })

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
const tripGone = computed(() => [403, 404].includes(loadError.value?.statusCode ?? 0))

const {
  heldIds,
  hold: holdDelete,
  undo: undoDelete,
  pause: pauseDelete,
  resume: resumeDelete,
  flush: flushDelete,
} = useHeldDelete()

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

const { data: ideas, refresh: refreshIdeas } = useLazyFetch<SavedIdea[]>(
  `/api/trips/${tripId}/ideas`,
)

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

const {
  data: expensePage,
  error: expensesError,
  refresh: refreshExpensesList,
} = useLazyFetch(`/api/trips/${tripId}/expenses`, { query: expenseQuery })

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
const {
  data: expenseSummary,
  error: summaryError,
  refresh: refreshExpenseSummary,
} = useLazyFetch<TripExpenseSummary>(
  `/api/trips/${tripId}/expenses/summary`,
  // "Today" has to come from the viewer's own calendar. The server used to
  // derive it from `new Date().toISOString()`, which is UTC, so burn rate and
  // elapsed days were a day out for everyone east or west of it.
  { query: { today: todayCalendarDate() } },
)

useKeepLastLoaded(expenseSummary, summaryError, () =>
  toastError("Couldn't update the totals. Reload the page to try again."),
)
const expensesFailed = computed(
  () =>
    (!!expensesError.value && !expensePage.value) ||
    (!!summaryError.value && !expenseSummary.value),
)

/** The list and the summary are two views of the same data; refresh together. */
async function refreshExpenses() {
  await Promise.all([refreshExpensesList(), refreshExpenseSummary()])
}

const {
  data: tripFlights,
  error: flightsError,
  refresh: refreshFlights,
} = useLazyFetch(`/api/trips/${tripId}/flights`)
useKeepLastLoaded(tripFlights, flightsError, () =>
  toastError("Couldn't refresh the flights. Reload the page to try again."),
)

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
// - aiMutating: a flow that rewrites activities is in flight (fill-gaps / optimize)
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
const { remember: rememberDay, restore: restoreDay, canRestore } = useDayUndo(tripId)

// Trip flights
async function deleteTripFlight(flightId: string) {
  const flight = tripFlights.value?.find((f) => f.id === flightId)
  if (!flight || !trip.value) return
  const ok = await confirm({
    ...deleteFlightPrompt({ ...flight, trip: trip.value }),
    confirmText: "Delete flight",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/flights/${flightId}`, { method: "DELETE" })
  } catch (e: unknown) {
    console.error("Failed to delete flight:", e)
    toastError(`Couldn't delete ${flight.flightNumber}. Please try again.`)
    return
  }
  await refreshFlights()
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
const addActivityModal = ref({ open: false, dayId: "" })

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

// The check follows the plan, so a problem shows on its stop without being asked for.
const tripReview = useTripReview(tripId, () =>
  JSON.stringify([trip.value?.countryCode, sortedDays.value]),
)
const {
  hidden: hiddenFindings,
  load: loadHiddenFindings,
  hide: hideFinding,
} = useHiddenFindings(tripId, sortedDays)
onMounted(() => {
  loadHiddenFindings()
  void tripReview.check()
})
// The server still has a stop whose delete is being held for Undo.
const reviewFindings = computed(() =>
  tripReview.findings.value.filter((f) => !f.activityIds?.some((id) => heldIds.value.has(id))),
)

const { data: dayNotes, refresh: refreshDayNotes } = useLazyFetch(
  `/api/trips/${tripId}/day-notes`,
  { server: false },
)
// The loaded trip, not the visible one: a stop held for Undo is still on the server.
useRefreshOnChange(() => loadedTrip.value && dayNotesKey(loadedTrip.value), refreshDayNotes)
const activeDayNote = computed(() => dayNotes.value?.find((n) => n.dayId === activeDayId.value))

const activeDay = computed(() => sortedDays.value.find((d) => d.id === activeDayId.value) ?? null)

const activeDayActivities = computed(() => activeDay.value?.activities ?? [])

const activeTransportMode = computed<TravelMode>(
  () => trip.value?.preferences?.transportMode ?? "driving",
)

const transportUpdating = ref(false)

onBeforeUnmount(() => void flushDelete())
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

async function handleTransportModeChange(mode: TravelMode) {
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

      const hasUnenriched = day.activities.some(needsLocation)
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

/** Applied moves, by card. Undone by moving back, which keeps comments and votes. */
const appliedMoves = sessionMap<MovedStop>(`plantrip:undo-moves:${tripId}`)
/** Which applied cards this tab can undo, or already has. */
const cardUndo = sessionMap<"undoable" | "undone">(`plantrip:undo-cards:${tripId}`)

function restoredUndo(proposals: Proposal[]) {
  const pick = (test: (p: Proposal) => boolean) =>
    Object.fromEntries(proposals.filter(test).map((p) => [p.id, true]))
  return {
    proposalUndoable: pick(
      (p) => cardUndo.get(p.id) === "undoable" && (appliedMoves.has(p.id) || canRestore(p.dayId)),
    ),
    proposalUndone: pick((p) => cardUndo.get(p.id) === "undone"),
  }
}

// Hydrate the dock once, when history lands. Guarded on an empty thread so a
// slow history response can never clobber a turn the user already started —
// and so a later `refresh()` doesn't wipe the live conversation.
watch(
  chatHistory,
  (rows) => {
    if (!rows || rows.length === 0 || aiMessages.value.length > 0) return
    aiMessages.value = rows.map((r) => ({
      ...restoredUndo(r.proposals ?? []),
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
      // The transcript row id — identical to the local id for a restored
      // message, and filled in from the `done` frame for a live one.
      serverId: r.id,
      proposalStates: Object.fromEntries(
        Object.entries(r.proposalStates).map(([pid, s]) => [pid, s.state]),
      ),
      proposalSuperseded: Object.fromEntries(
        Object.entries(r.proposalStates).map(([pid, s]) => [pid, s.superseded]),
      ),
      proposalKept: Object.fromEntries(
        Object.entries(r.proposalStates).flatMap(([pid, s]) => (s.kept ? [[pid, s.kept]] : [])),
      ),
      timestamp: new Date(r.createdAt).getTime(),
    }))
  },
  { immediate: true },
)

const {
  phase: generatePhase,
  sheetOpen: generateSheetOpen,
  loading: generateLoading,
  offer: generateOffer,
  errorMessage: generateError,
  noticeMessage: generateNotice,
  creditsRemaining: generateCredits,
  rows: outlineRows,
  targets: draftTargets,
  currentIndex: draftIndex,
  cancelling: draftCancelling,
  pausing: draftPausing,
  outcomes: draftOutcomes,
  doneText: draftedMessage,
  canRetry: canRetryDrafts,
  open: openGenerate,
  close: closeGenerate,
  start: startOutline,
  draft: draftDays,
  cancel: cancelDrafting,
  retry: retryDrafts,
  keepAll: keepAllDrafts,
  dismiss: dismissDrafted,
} = useGenerateFullItinerary(tripId, { onDraft: pushDraft, keepDraft })
const draftingDays = computed(() => generatePhase.value === "drafting")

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

function focusStopMenu(stopId: string) {
  const stop = document.getElementById(`activity-${stopId}`)
  // Viewers have no menu.
  const target =
    stop?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ??
    stop?.querySelector<HTMLElement>("a, button")
  target?.focus()
}

async function handleHideFinding(finding: ReviewFinding, stopId: string) {
  hideFinding(finding, stopId)
  await nextTick()
  // The button that was pressed is gone, unless another problem took its place.
  focusStopMenu(stopId)
}

function handleSuggestFix(finding: ReviewFinding) {
  void whenSet(aiDockRef).then((dock) => dock.open())
  if (aiChatLoading.value) {
    toastInfo("Wait for this reply to finish, then ask again.")
    return
  }
  void handleAiSubmit(fixRequest(finding))
}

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
      throw new Error(discussErrorText(res.status, res.headers, detail))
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
    // The worker sees a chat turn start but not end, and the turn can change the trip.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    navigator.serviceWorker?.controller?.postMessage({ type: "wrote" })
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

/** Rows left ticked per card. Absent until the traveler changes one. */
const proposalTicks = ref<Record<string, string[]>>({})

/** The card with only the rows the traveler left ticked, or null when none are. */
function chosenPart(proposal: Proposal): Proposal | null {
  const day = trip.value?.days.find((d) => d.id === proposal.dayId)
  return trimProposal(proposal, tickedKeys(proposal, day, proposalTicks.value[proposal.id]))
}

function patchMessage(messageId: string, patch: (m: ChatMessage) => Partial<ChatMessage>) {
  aiMessages.value = aiMessages.value.map((m) => (m.id === messageId ? { ...m, ...patch(m) } : m))
}

function markProposalUndoable(messageId: string, proposalId: string) {
  patchMessage(messageId, (m) => ({
    proposalUndoable: { ...m.proposalUndoable, [proposalId]: true },
  }))
  cardUndo.set(proposalId, "undoable")
}

interface MovedStop {
  activityId: string
  fromDayId: string
  fromIndex: number
  fromTime: string | null
  toDayId: string
}

async function markUndone(isUndone: (p: Proposal, m: ChatMessage) => boolean) {
  const undone = aiMessages.value.flatMap((message) =>
    (message.proposals ?? [])
      .filter((p) => message.proposalStates?.[p.id] === "applied" && isUndone(p, message))
      .map((proposal) => ({ message, proposal })),
  )
  await Promise.all(
    undone.map(async ({ message, proposal }) => {
      const waiting =
        proposal.draft === true && (await saveCardState(message.id, proposal.id, "pending"))
      if (waiting) cardUndo.delete(proposal.id)
      else cardUndo.set(proposal.id, "undone")
      aiMessages.value = aiMessages.value.map((m) =>
        m.id === message.id ? withCardUndone(m, proposal.id, waiting ? "waiting" : "undone") : m,
      )
    }),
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
        touchedDays(p).includes(dayId) &&
        m.proposalStates?.[p.id] === "applied" &&
        !exceptIds.includes(p.id),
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
async function persistDismissal(messageId: string, proposalId: string, reason?: DismissReason) {
  await saveCardState(messageId, proposalId, "dismissed", reason)
}

/** False when the server still holds the old answer. */
async function saveCardState(
  messageId: string,
  proposalId: string,
  state: "dismissed" | "pending",
  reason?: DismissReason,
): Promise<boolean> {
  const serverId = serverMessageId(messageId)
  if (!serverId) return true
  try {
    await $fetch(`/api/trips/${tripId}/chat/proposal-state`, {
      method: "POST",
      body: { messageId: serverId, proposalId, state, reason },
    })
    return true
  } catch {
    return false
  }
}

async function applyOneProposal(
  messageId: string,
  proposal: Proposal,
): Promise<{ ok: boolean; message?: string; error?: string; enrichmentFailures: number }> {
  const day = trip.value?.days.find((d) => d.id === proposal.dayId)
  const before = day && captureDay(day)
  const rows = proposalRowKeys(proposal)
  const chosen = tickedKeys(proposal, day, proposalTicks.value[proposal.id])
  const keep = chosen.length < rows.length ? chosen : undefined
  setProposalState(messageId, proposal.id, "applying")
  try {
    const result = await $fetch<{
      message?: string
      enrichmentFailures?: number
      dayContent: string | null
      moved?: MovedStop
    }>(`/api/trips/${tripId}/proposals/apply`, {
      method: "POST",
      // The route records the apply against this row — including the day's
      // new version, which it reads server-side — so the Applied stamp
      // survives a reload and Undo can tell "nothing changed since" from
      // "someone edited this day after you applied".
      body: { proposal, chatMessageId: serverMessageId(messageId), keep },
    })
    setProposalState(messageId, proposal.id, "applied")
    if (keep) {
      patchMessage(messageId, (m) => ({ proposalKept: { ...m.proposalKept, [proposal.id]: keep } }))
    }
    if (result.moved) {
      appliedMoves.set(proposal.id, result.moved)
      markProposalUndoable(messageId, proposal.id)
    } else if (before && proposal.kind !== "remember") {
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
    return { ok: false as const, error: applyErrorText(e), enrichmentFailures: 0 }
  }
}

/** The stops these cards would take off the plan, counting only ticked rows. */
function removalStops(proposals: Proposal[]) {
  const ids = new Set(
    proposals.flatMap((proposal) => {
      const p = chosenPart(proposal)
      if (p?.kind === "remove-activities") return p.payload.activityIds
      return p?.kind === "swap-activity" ? [p.payload.activityId] : []
    }),
  )
  return (trip.value?.days ?? []).flatMap((d) => d.activities).filter((a) => ids.has(a.id))
}

/**
 * The confirm text for a removal, or null when there is nothing to warn about.
 * A swap warns only when it would lose something Undo can't bring back.
 */
async function removalWarning(proposals: Proposal[]): Promise<string | null> {
  const stops = removalStops(proposals)
  if (stops.length === 0) return null
  const impact = await $fetch<RemovalImpact>(`/api/trips/${tripId}/activities/removal-impact`, {
    query: { ids: stops.map((s) => s.id).join(",") },
  }).catch(() => null)
  const losesNothing = impact && !impact.comments && !impact.votes && !impact.expenses
  if (losesNothing && !proposals.some((p) => p.kind === "remove-activities")) return null
  return removalConfirmText(
    stops.map((s) => s.name),
    impact,
  )
}

async function handleAiApplyProposal(messageId: string, proposal: Proposal) {
  const text = `${appliedProposalText(chosenPart(proposal) ?? proposal, dayLabels.value[proposal.dayId] ?? "the day", dayLabels.value)}.`
  const warning = await removalWarning([proposal])
  if (warning) {
    const removing = removalStops([proposal]).length
    const swap = proposal.kind === "swap-activity"
    const ok = await confirm({
      title: swap
        ? "Swap this stop?"
        : removing === 1
          ? "Remove this stop?"
          : `Remove ${removing} stops?`,
      message: warning,
      confirmText: swap ? "Swap" : "Remove",
      destructive: true,
    })
    if (!ok) return
  }
  const res = await applyOneProposal(messageId, proposal)
  if (res.error) toastError(res.error)
  await refresh()
  if (!res.ok) return
  if (proposal.kind === "remember") {
    toastSuccess(text)
    return
  }
  const changed = touchedDays(proposal)
  changed.forEach((dayId) => lapseAppliedCards(dayId, [proposal.id]))
  // A card can target a day other than the one on screen, and the change
  // would otherwise look like it did nothing.
  if (!changed.includes(activeDayId.value ?? "")) activeDayId.value = proposal.dayId
  const partial = res.enrichmentFailures > 0 || proposal.draft
  toastWithAction(partial ? (res.message ?? text) : text, {
    label: "Undo",
    onClick: () => handleUndoProposal(proposal),
  })
}

/** True when it was put back. `quiet` leaves the success message to the caller. */
async function handleUndoProposal(proposal: Proposal, { quiet = false } = {}): Promise<boolean> {
  const moved = appliedMoves.get(proposal.id)
  if (!moved) return handleAiUndo(proposal.dayId, { quiet })
  let ok = false
  try {
    await moveStop(moved.activityId, moved.fromDayId, moved.fromIndex, moved.fromTime)
    appliedMoves.delete(proposal.id)
    await markUndone((p) => p.id === proposal.id)
    ok = true
    if (!quiet) toastSuccess(`Moved back to ${dayLabels.value[moved.fromDayId] ?? "its day"}.`)
  } catch (e: unknown) {
    toastError(`Could not move it back. ${moveProblem(e)}`)
  }
  await refresh()
  return ok
}

async function handleAiApplyGroup(messageId: string, proposals: Proposal[]) {
  // The dock filters out cards a later edit has superseded, so a group can
  // arrive empty. Nothing to confirm and nothing to apply.
  if (proposals.length === 0) return
  const dayIds = [...new Set(proposals.flatMap(touchedDays))]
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
  const undoable: Proposal[] = []
  // Moves go last, so each day's Undo snapshot is of the day before any of this.
  const ordered = [
    ...proposals.filter((p) => p.kind !== "move-activity"),
    ...proposals.filter((p) => p.kind === "move-activity"),
  ]
  for (const p of ordered) {
    const res = await applyOneProposal(messageId, p)
    if (res.ok) {
      applied++
      touchedDays(p).forEach((dayId) => changedDayIds.add(dayId))
      if (p.kind !== "remember") undoable.push(p)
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
  const tone = applied === proposals.length ? "success" : "info"
  if (undoable.length === 0) {
    toastInfo(summary)
    return
  }
  toastWithAction(summary, { label: "Undo all", onClick: () => undoGroup(undoable) }, tone)
}

/** Newest first, so a day is back as its snapshot expects before it is restored. */
async function undoGroup(applied: Proposal[]) {
  const restored = new Set<string>()
  let undone = 0
  let failed = 0
  for (const p of applied.toReversed()) {
    if (!appliedMoves.has(p.id)) {
      if (restored.has(p.dayId)) continue
      restored.add(p.dayId)
    }
    if (await handleUndoProposal(p, { quiet: true })) undone++
    else failed++
  }
  if (undone > 0)
    toastSuccess(failed > 0 ? "The other changes were undone." : "All changes undone.")
}

function handleAiDismissGroup(messageId: string, proposalIds: string[]) {
  proposalIds.forEach((id) => handleAiDismissProposal(messageId, id))
}

function handleAiDismissProposal(messageId: string, proposalId: string, reason?: DismissReason) {
  setProposalState(messageId, proposalId, "dismissed")
  void persistDismissal(messageId, proposalId, reason)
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

async function handleAiUndo(dayId: string, { quiet = false } = {}): Promise<boolean> {
  try {
    const outcome = await restoreDay(dayId)
    if (outcome === "restored") {
      await markUndone(
        (p, m) =>
          p.dayId === dayId &&
          p.kind !== "remember" &&
          p.kind !== "move-activity" &&
          m.proposalUndoable?.[p.id] === true &&
          m.proposalSuperseded?.[p.id] !== true,
      )
      await refresh()
      if (!quiet) toastSuccess("Change undone.")
      return true
    } else if (outcome === "changed") {
      lapseAppliedCards(dayId)
      await refresh()
      toastInfo(
        `${dayLabels.value[dayId] ?? "That day"} has changed since, so nothing was undone. Your later edits are safe.`,
      )
    } else {
      // No snapshot for this day in this tab. The dock only offers
      // Undo where one exists, so reaching here means the offer and the store
      // disagreed — say so rather than no-op silently.
      toastError("Undo only works in the tab where you applied it.")
    }
  } catch {
    toastError("Couldn't undo. Please try again.")
  }
  return false
}

async function handleQuickFillGaps() {
  if (!activeDay.value) return
  const dayId = activeDay.value.id
  if (draftingDays.value && draftTargets.value.some((row) => row.dayId === dayId)) {
    toastInfo(`${dayLabels.value[dayId]} is already in this round of drafts.`)
    return
  }
  aiMutating.value = true
  try {
    const { message, proposal, messageId } = await $fetch<DayDraftResponse>(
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
    if (proposal && messageId) {
      pushDraft({ message, proposal, messageId })
    } else {
      toastInfo(message)
      pushSystemMessage(message)
    }
  } catch (e: unknown) {
    const err = e as { data?: { message?: string } }
    const message = humanMessage(err.data?.message, "Couldn't fill this day. Please try again.")
    toastError(message)
    pushSystemMessage(message)
  } finally {
    aiMutating.value = false
    await refreshAiUsage()
  }
}

function pushSystemMessage(content: string) {
  aiMessages.value = [
    ...aiMessages.value,
    { id: makeMessageId(), role: "system", content, timestamp: Date.now() },
  ]
}

function pushDraft({ message, proposal, messageId }: ArrivedDraft) {
  aiMessages.value = [
    ...aiMessages.value,
    {
      id: makeMessageId(),
      serverId: messageId,
      role: "assistant",
      content: message,
      proposals: [proposal],
      timestamp: Date.now(),
    },
  ]
}

const dayDrafts = computed(() => latestDrafts(aiMessages.value))
const activeDraft = computed(() => dayDrafts.value.get(activeDayId.value ?? ""))
const activeDraftApplying = computed(() => {
  const draft = activeDraft.value
  const message = aiMessages.value.find((m) => m.id === draft?.messageId)
  return message?.proposalStates?.[draft?.proposal.id ?? ""] === "applying"
})

/** The draft panel is gone once answered, so focus goes to the day it was on. */
async function focusDay() {
  await nextTick()
  dayPanelRef.value?.focus({ preventScroll: true })
}

async function handleAddDraft({ messageId, proposal }: WaitingDraft) {
  await handleAiApplyProposal(messageId, proposal)
  if (!activeDraft.value) await focusDay()
}

const DISCARD_UNDO_MS = 8000

/** Kept from the server until Undo runs out, so a mis-tap never costs a paid draft. */
function handleDiscardDraft({ messageId, proposal }: WaitingDraft) {
  setProposalState(messageId, proposal.id, "dismissed")
  const save = pausableTimer(DISCARD_UNDO_MS, () => void persistDismissal(messageId, proposal.id))
  toastWithAction(
    `Suggestions for ${dayLabels.value[proposal.dayId] ?? "the day"} discarded.`,
    {
      label: "Undo",
      onClick: () => {
        save.cancel()
        setProposalState(messageId, proposal.id, "pending")
        void focusDay()
      },
      onPause: save.pause,
      onResume: save.resume,
    },
    "success",
    DISCARD_UNDO_MS,
  )
  void focusDay()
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
    `Optimize the route for ${dayLabels.value[activeDay.value.id] ?? "this day"}.`,
  )
}

const draftDayIds = computed(() => new Set(dayDrafts.value.keys()))
const emptyDays = computed(() => sortedDays.value.filter((d) => d.activities.length === 0))

async function handleGenerateFullItinerary() {
  if (draftingDays.value) {
    toastInfo("Your days are already being drafted.")
    return
  }
  const undrafted = emptyDays.value.filter((d) => !draftDayIds.value.has(d.id))
  await openGenerate(undrafted.map((d) => d.id))
  await refreshAiUsage()
}

async function handleStartOutline() {
  await startOutline()
  await refreshAiUsage()
}

const aiDockRef = ref<{ tuckAway: () => boolean; open: () => void } | null>(null)

async function handleDraftDays() {
  // The button that opened the sheet goes with the panel, so focus needs a new home.
  if (aiDockRef.value?.tuckAway()) void focusDay()
  await draftDays()
  await refreshAiUsage()
}

async function handleRetryDrafts() {
  await retryDrafts()
  await refreshAiUsage()
}

/** Days drafted in the last round that are still waiting for an answer. */
const waitingDrafted = computed(() =>
  draftOutcomes.value.filter((o) => o.result === "drafted" && draftDayIds.value.has(o.dayId)),
)
const showGenerateBar = computed(() => {
  if (draftingDays.value) return true
  if (generatePhase.value !== "done") return false
  const drafted = draftOutcomes.value.some((o) => o.result === "drafted")
  return waitingDrafted.value.length > 0 || canRetryDrafts.value || !drafted
})

/** The next waiting day after the one on screen, wrapping round to the first. */
async function handleReviewDrafts() {
  const current = sortedDays.value.findIndex((d) => d.id === activeDayId.value) + 1
  const waiting = waitingDrafted.value
  const next = waiting.find((o) => o.dayNumber > current) ?? waiting[0]
  if (!next) return
  handleNavigateToDay(next.dayId)
  await nextTick()
  dayPanelRef.value?.scrollIntoView({ behavior: "smooth", block: "start" })
  await focusDay()
}

const keepingDrafts = ref(false)
let keptDrafts: Proposal[] = []
let keepErrors: string[] = []
let keepUnlocated = 0

async function keepDraft(dayId: string): Promise<KeepResult> {
  const waiting = dayDrafts.value.get(dayId)
  if (!waiting) return "gone"
  const result = await applyOneProposal(waiting.messageId, waiting.proposal)
  if (!result.ok) {
    if (result.error) keepErrors.push(result.error)
    return "failed"
  }
  keepUnlocated += result.enrichmentFailures
  keptDrafts.push(waiting.proposal)
  return "kept"
}

async function handleKeepAllDrafts() {
  if (keepingDrafts.value) return
  keepingDrafts.value = true
  keptDrafts = []
  keepErrors = []
  keepUnlocated = 0
  try {
    const { kept, failed } = await keepAllDrafts()
    const applied = keptDrafts
    await refresh()
    applied.forEach((p) => lapseAppliedCards(p.dayId, [p.id]))
    const text = keptText({ kept, failed, unlocated: keepUnlocated, errors: keepErrors })
    if (applied.length === 0) {
      if (text) toastError(text)
      return
    }
    const tone = failed.length === 0 ? "success" : "info"
    toastWithAction(text, { label: "Undo all", onClick: () => undoGroup(applied) }, tone)
    await focusDay()
  } finally {
    keepingDrafts.value = false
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
  const warning = clearWarning(aiMessages.value)
  if (warning) {
    const ok = await confirm({
      title: "Clear conversation?",
      message: warning,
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
let notesErrorToast: number | null = null
async function handleUpdateDayNotes(dayId: string, notes: string | null) {
  if (notesErrorToast !== null) dismissToast(notesErrorToast)
  notesErrorToast = null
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
    notesErrorToast = toastError("Could not save the day notes. Please try again.")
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

async function handlePinActivity(activity: TripActivity) {
  const dayId = findDayForActivity(activity.id)
  if (!dayId) return
  const locked = !activity.locked
  const setPin = (value: boolean) =>
    editDay(dayId, (day) => ({
      activities: day.activities.map((a) => (a.id === activity.id ? { ...a, locked: value } : a)),
    }))
  setPin(locked)
  try {
    await $fetch(`/api/trips/${tripId}/activities/${activity.id}`, {
      method: "PUT",
      body: { locked },
    })
    toastSuccess(
      locked ? `Pinned. AI can't move or remove ${activity.name}.` : `Unpinned ${activity.name}.`,
    )
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to pin activity:", e)
    setPin(!locked)
    toastError(`Could not ${locked ? "pin" : "unpin"} ${activity.name}. Please try again.`)
  }
}

/** Without an index the server slots the stop in by its time. */
function moveStop(
  activityId: string,
  itineraryDayId: string,
  index?: number,
  suggestedTime?: string | null,
) {
  return $fetch<{ fromDayId: string; fromIndex: number; toDayId: string }>(
    `/api/trips/${tripId}/activities/${activityId}/move`,
    { method: "POST", body: { itineraryDayId, index, suggestedTime } },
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
  focusStopMenu(activity.id)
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
    onSettled: async () => {
      await refresh()
      await tripReview.check()
    },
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
    {
      label: "Undo",
      onClick: () => undoDelete(activity.id),
      onPause: () => pauseDelete(activity.id),
      onResume: () => resumeDelete(activity.id),
    },
    "success",
    UNDO_MS,
  )
}

const wideScreen = useWideScreen()

// Below lg the day shows as a list or a map, never both.
const dayView = ref<"list" | "map">("list")
// Loading a map is billed, so a phone loads it on the first look and then keeps it.
const mapWanted = ref(false)
watchEffect(() => {
  if (wideScreen.value || dayView.value === "map") mapWanted.value = true
})

const dayPanelRef = ref<HTMLElement | null>(null)
watch(
  dayView,
  (view) => {
    if (view === "map" && !wideScreen.value) {
      dayPanelRef.value?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  },
  { flush: "post" },
)

async function handleActivityClick(activity: TripActivity) {
  highlightedActivityId.value = activity.id
  // Below lg the map is not beside the list, so a tap there would seem to do nothing.
  if (!wideScreen.value && !isViewer.value && !aiMutating.value) {
    handleEditActivity(activity)
    return
  }
  if (activity.lat == null || activity.lng == null) return
  dayView.value = "map"
  await nextTick()
  ;(await whenSet(tripMapRef)).centerOnActivity(activity)
}

async function handleAccommodationFocus(point: { lat: number; lng: number }) {
  dayView.value = "map"
  await nextTick()
  ;(await whenSet(tripMapRef)).centerOnPoint(point)
}

async function revealStop(stopId: string) {
  highlightedActivityId.value = stopId
  dayView.value = "list"
  await nextTick()
  document
    .getElementById(`activity-${stopId}`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" })
}

function handleMarkerClick(activity: TripActivity) {
  void revealStop(activity.id)
}

function handleAddActivity(dayId: string) {
  addActivityModal.value = { open: true, dayId }
}

async function handleActivityAdded(payload: {
  activity: TripActivity
  segments: TripDay["travelSegments"]
  dayId: string
}) {
  editDay(payload.dayId, (day) => ({
    activities: withAddedStop(day.activities, payload.activity),
    travelSegments: payload.segments,
  }))
  // Sending a held delete starts a refresh that may predate this save.
  void refresh()
  const { activity, dayId } = payload
  toastWithAction(`Added ${activity.name} to ${dayName(dayId)}.`, {
    label: "Undo",
    onClick: () => undoAdd(activity),
  })
  activeDayId.value = dayId
  await nextTick()
  // The button that opened the sheet may be gone or on another day.
  focusStopMenu(activity.id)
  await revealStop(activity.id)
}

async function undoAdd(activity: TripActivity) {
  try {
    await $fetch(`/api/trips/${tripId}/activities/${activity.id}`, { method: "DELETE" })
    toastSuccess(`Removed ${activity.name}.`)
  } catch (e: unknown) {
    console.error("Failed to undo adding a stop:", e)
    toastError(`Could not remove ${activity.name}. Delete it from its menu instead.`)
  }
  await refresh()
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

function exportTrip(run: () => unknown) {
  showMoreMenu.value = false
  void run()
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
  showShareMenu.value = false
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
    await sendShareLink("Link created, but your browser blocked copying. Copy it here:")
  }
}

const canShare = import.meta.client && deviceShare() !== undefined

async function sendShareLink(blockedMessage: string) {
  if (!shareUrl.value) return
  const link = { title: tripDisplayName.value, url: shareUrl.value }
  const sent = await sendLink(link, { share: deviceShare(), copy: copyText })
  if (sent === "shared" || sent === "cancelled") {
    showShareMenu.value = false
    return
  }
  if (sent === "blocked") {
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

const panelsLoaded = ref(false)
async function loadPanels() {
  await loadTripPanels()
  panelsLoaded.value = true
}
const tabsReady = ref(false)
onNuxtReady(async () => {
  await loadPanels()
  await loadTripTabs()
  tabsReady.value = true
})
const offline = useOffline()
function saveTrip(worker: ServiceWorker | null, afterWrite = false) {
  if (offline.value || !canWarmTrip(navigator)) return
  // A service worker has no targetOrigin argument.
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  worker?.postMessage({ type: "save-trip", id: tripId, today: todayCalendarDate(), afterWrite })
}
watch(
  () => tabsReady.value && !!trip.value,
  async () => {
    if (import.meta.dev || !("serviceWorker" in navigator) || !canWarmTrip(navigator)) return
    saveTrip((await navigator.serviceWorker.ready).active)
  },
  { once: true },
)

// A refetch updates the data but not the HTML used by an offline reload.
function saveChanges() {
  if (!import.meta.dev && trip.value) saveTrip(navigator.serviceWorker?.controller, true)
}
function onVisibilityChange() {
  if (document.hidden) saveChanges()
}
onMounted(() => document.addEventListener("visibilitychange", onVisibilityChange))
onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", onVisibilityChange)
  saveChanges()
})
const sheetWanted = () =>
  showSettingsSheet.value ||
  generateSheetOpen.value ||
  editModalOpen.value ||
  addActivityModal.value.open
watch(sheetWanted, (wanted) => {
  if (wanted && !panelsLoaded.value) void loadPanels()
})
</script>

<template>
  <div>
    <!-- First load only. Swapping the page out on a refresh would drop half-typed
         text and the result of any save still running in it. -->
    <SkeletonTripDetail v-if="!trip && status === 'pending'" />

    <div v-else-if="!trip" role="alert" class="py-24 text-center">
      <p class="text-sand-700">
        {{ tripGone ? "Trip not found." : "Couldn't load this trip." }}
      </p>
      <div class="mt-4 flex flex-wrap justify-center gap-2">
        <AppButton v-if="!tripGone" look="primary" @click="refresh()">Try again</AppButton>
        <AppButton to="/dashboard">Back to my trips</AppButton>
      </div>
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
      <div class="flex items-center justify-between gap-1 sm:gap-3">
        <div class="flex min-w-0 flex-1 items-center gap-1">
          <AppButton
            to="/dashboard"
            look="quiet"
            icon="lucide:arrow-left"
            label="Back to my trips"
            class="-ml-2"
          />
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
          <AppButton
            v-if="!isViewer"
            look="quiet"
            icon="lucide:sliders-horizontal"
            label="Trip settings"
            @click="showSettingsSheet ? (showSettingsSheet = false) : openSettings()"
          />

          <PopoverButton
            v-if="tripRole === 'owner'"
            v-model:open="showShareMenu"
            :icon="shareCopied ? 'lucide:check' : shareActive ? 'lucide:link' : 'lucide:share-2'"
            :label="
              shareCopied ? 'Share link copied' : shareActive ? 'Share options' : 'Share a link'
            "
            :loading="shareLoading"
          >
            <template v-if="!shareActive">
              <p class="px-3 pb-2 pt-1.5 text-sm text-sand-600">
                Anyone with the link can view and copy this trip. Notes, costs, hotels and bookings
                stay private.
              </p>
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="handleToggleShare('30d')"
              >
                <Icon name="lucide:clock" class="h-4 w-4 text-sand-500" />
                Share for 30 days
              </button>
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="handleToggleShare('never')"
              >
                <Icon name="lucide:infinity" class="h-4 w-4 text-sand-500" />
                Share until I revoke it
              </button>
            </template>
            <template v-else>
              <p v-if="shareExpiryLabel" class="px-3 pb-2 pt-1.5 text-sm text-sand-600">
                {{ shareExpiryLabel }}
              </p>
              <div v-if="shareCopyBlocked" class="px-3 pb-2">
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
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="sendShareLink('Your browser blocked copying. Copy it here:')"
              >
                <Icon
                  :name="canShare ? 'lucide:send' : 'lucide:copy'"
                  class="h-4 w-4 text-sand-500"
                />
                {{ canShare ? "Send link" : "Copy link" }}
              </button>
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-red-700 hover:bg-red-50"
                @click="handleToggleShare()"
              >
                <Icon name="lucide:link-2-off" class="h-4 w-4" />
                Revoke link
              </button>
            </template>
          </PopoverButton>

          <PopoverButton
            v-model:open="showMoreMenu"
            icon="lucide:more-horizontal"
            label="More options"
          >
            <button
              type="button"
              class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
              @click="exportTrip(handleExportKml)"
            >
              <Icon name="lucide:map" class="h-4 w-4 text-sand-500" />
              Export KML
            </button>
            <button
              type="button"
              class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
              @click="exportTrip(handleExportPdf)"
            >
              <Icon name="lucide:file-down" class="h-4 w-4 text-sand-500" />
              Export PDF
            </button>
          </PopoverButton>
        </div>
      </div>

      <AppButton
        v-if="!trip.countryCode && !isViewer"
        icon="lucide:map-pin"
        class="mt-2"
        @click="openSettings('country')"
      >
        Set a destination
      </AppButton>

      <div class="mt-1 sm:mt-6">
        <TripDetailTabs v-model="activeTab" />
      </div>

      <GenerateBar
        v-if="showGenerateBar && !isViewer"
        class="mt-3"
        :drafting="draftingDays"
        :day-number="draftTargets[draftIndex]?.dayNumber ?? 1"
        :position="draftIndex + 1"
        :total="draftTargets.length"
        :cancelling="draftCancelling"
        :pausing="draftPausing"
        :done-text="draftedMessage"
        :can-retry="canRetryDrafts"
        :waiting="waitingDrafted.length"
        :keeping="keepingDrafts"
        @cancel="cancelDrafting"
        @retry="handleRetryDrafts"
        @review="handleReviewDrafts"
        @keep-all="handleKeepAllDrafts"
        @dismiss="dismissDrafted"
      />

      <!-- Itinerary tab -->
      <!-- Overview tab -->
      <div v-if="activeTab === 'overview'" class="mt-6">
        <div
          v-if="expensesFailed"
          role="alert"
          class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
        >
          <p class="min-w-0 text-sm text-sand-700">Couldn't load this trip's expenses.</p>
          <AppButton @click="refreshExpenses()">Try again</AppButton>
        </div>
        <LazyTripOverview
          :trip="trip"
          :trip-id="tripId"
          :sorted-days="sortedDays"
          :summary="expenseSummary ?? null"
          :currency-code="trip.currencyCode ?? 'USD'"
          :airports="tripAirports"
          :day-notes="dayNotes"
          :readonly="isViewer"
          @navigate-to-day="handleNavigateToDay"
          @refreshed="refresh"
        />
      </div>

      <div v-else-if="activeTab === 'itinerary'" class="mt-4 sm:mt-6">
        <DayStrip
          :days="sortedDays"
          :active-day-id="activeDayId"
          :today="todayDate"
          :draft-day-ids="draftDayIds"
          @select="activeDayId = $event"
        />

        <!-- Active day content -->
        <div
          v-if="activeDay"
          ref="dayPanelRef"
          tabindex="-1"
          class="mt-8 scroll-mt-[var(--app-header-offset,5rem)] focus:outline-none sm:mt-6 lg:mt-3"
        >
          <DayHeading
            v-model:view="dayView"
            :day="activeDay"
            :mode="activeTransportMode"
            :saving-mode="transportUpdating"
            :readonly="isViewer"
            :directions-url="activeDayMapsUrl"
            @update:mode="handleTransportModeChange"
          />

          <!-- Keyed by day, so an open note closes when the day changes. -->
          <DayHolidayNote
            v-if="activeDayNote"
            :key="activeDayNote.dayId"
            :note="activeDayNote"
            class="mt-3"
          />

          <div class="mt-5 lg:mt-3 lg:flex lg:gap-6">
            <!-- Left: stay, stops, notes, saved ideas -->
            <div class="min-w-0 flex-1 space-y-4 lg:block" :class="{ hidden: dayView === 'map' }">
              <DayDraft
                v-if="activeDraft && !isViewer"
                :key="activeDraft.proposal.id"
                :proposal="activeDraft.proposal"
                :day="activeDay"
                :day-label="dayLabels[activeDay.id] ?? 'this day'"
                :ticked="proposalTicks[activeDraft.proposal.id]"
                :applying="activeDraftApplying"
                :locked="aiMutating"
                @add="handleAddDraft(activeDraft)"
                @discard="handleDiscardDraft(activeDraft)"
                @tick="proposalTicks = { ...proposalTicks, [activeDraft.proposal.id]: $event }"
              />

              <!-- Accommodation (hidden for viewers) -->
              <AccommodationSection
                v-if="!isViewer"
                ref="accommodationSectionRef"
                :trip-id="tripId"
                :day-id="activeDay.id"
                :days="sortedDays"
                :near="searchNear(sortedDays, activeDay.id)"
                :previous-stay-name="activeDayStartLocation?.name ?? null"
                :arrival-flight="activeDayArrivalFlight"
                :departure-flight="activeDayDepartureFlight"
                @focus-map="handleAccommodationFocus"
                @editing="stayEditorOpen = $event"
                @updated="refresh"
              />

              <!-- Activities for this day. During a mutating AI flow (fill /
                   optimize / generate) the list stays VISIBLE but dims and locks
                   so the user never watches their day go blank mid-rewrite — the
                   map keeps showing the same stops, so the two panels agree. -->
              <div class="relative">
                <div
                  v-if="aiMutating"
                  class="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-sand-900/85 px-2.5 py-1 text-sm font-medium text-sand-50"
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
                    :findings="reviewFindings"
                    :hidden-findings="hiddenFindings"
                    :can-suggest-fix="!isViewer"
                    @suggest-fix="handleSuggestFix"
                    @hide-finding="handleHideFinding"
                    @edit-activity="handleEditActivity($event)"
                    @edit-activity-time="handleEditActivity($event, true)"
                    @move-activity="handleMoveActivity"
                    @shift-activity="
                      (stop, toIndex) => handleShiftActivity(stop, activeDay!.id, toIndex)
                    "
                    @pin-activity="handlePinActivity"
                    @delete-activity="handleDeleteActivity"
                    @click-activity="handleActivityClick"
                    @add-activity="handleAddActivity"
                    @reordered="handleReordered"
                    @update-notes="handleUpdateDayNotes"
                    @toggle-participant="handleToggleParticipant"
                  >
                    <template v-if="!hasActivities && !isViewer" #empty>
                      <section class="rounded-2xl border border-sand-200 bg-white p-5">
                        <h3 class="text-base font-semibold text-sand-900">Start with one place</h3>
                        <p class="mt-1 text-sm text-sand-600">
                          Add somewhere you already want to go, or let AI draft every day for you to
                          change.
                        </p>
                        <div class="mt-4 flex flex-wrap gap-2">
                          <AppButton
                            look="primary"
                            icon="lucide:plus"
                            :disabled="aiMutating"
                            @click="handleAddActivity(activeDay.id)"
                          >
                            Add a place
                          </AppButton>
                          <AppButton
                            icon="lucide:wand-2"
                            :disabled="draftingDays || aiMutating"
                            @click="handleGenerateFullItinerary"
                          >
                            Let AI draft the trip
                          </AppButton>
                        </div>
                      </section>
                    </template>
                  </DaySection>
                </div>
              </div>

              <!-- Ideas bucket (hidden for viewers) -->
              <IdeasBucket
                v-if="!isViewer"
                :trip-id="tripId"
                :ideas="ideas ?? []"
                :days="sortedDays"
                :active-day-id="activeDay.id"
                @refresh="handleIdeasRefresh"
              />

              <!-- On a phone it floats, clear of the bottom bar and the AI button. It never
                   floats over a waiting draft, where it would cover the draft's own buttons. -->
              <div
                v-if="!isViewer && activeDay.activities.length && !stayEditorOpen"
                class="mr-25 pointer-events-none flex sm:static sm:mr-46 lg:mr-0"
                :class="
                  !activeDraft && 'sticky bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-20'
                "
              >
                <AppButton
                  icon="lucide:plus"
                  class="pointer-events-auto"
                  :disabled="aiMutating"
                  @click="handleAddActivity(activeDay.id)"
                >
                  <span class="sm:hidden">Add a stop</span>
                  <span class="hidden sm:inline">Add to {{ dayLabel(activeDay.date) }}</span>
                </AppButton>
              </div>
            </div>

            <!-- Right: Map -->
            <div class="lg:block lg:w-[480px] lg:shrink-0" :class="{ hidden: dayView !== 'map' }">
              <div
                class="h-[60dvh] min-h-80 overflow-hidden rounded-2xl shadow-lg lg:sticky lg:top-24 lg:h-[calc(100dvh-26rem)] lg:min-h-112"
              >
                <LazyTripMap
                  v-if="mapWanted"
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
        <LazyItineraryReviewPanel
          :findings="reviewFindings"
          :checked="tripReview.checked.value"
          :checking="tripReview.checking.value"
          :check-failed="tripReview.checkFailed.value"
          :has-stops="hasActivities"
          :days="sortedDays"
          :deeper="tripReview.deeper.value"
          :deeper-is-old="tripReview.deeperIsOld.value"
          :deeper-loading="tripReview.deeperLoading.value"
          :deeper-error="tripReview.deeperError.value"
          :can-edit="!isViewer"
          @fix="handleReviewFix"
          @check="tripReview.check()"
          @ask-deeper="tripReview.askDeeper()"
        />
      </div>

      <!-- Notes tab -->
      <div v-else-if="activeTab === 'notes'" class="mt-8 space-y-6 max-w-3xl">
        <LazyTripNotesPanel
          :trip-id="tripId"
          :notes="trip.tripNotes ?? null"
          :readonly="isViewer"
          @saved="(notes) => editTrip({ tripNotes: notes })"
        />
        <LazyChecklistPanel :trip-id="tripId" :readonly="isViewer" />
      </div>

      <!-- Expenses tab -->
      <div v-else-if="activeTab === 'expenses'" class="mt-8 max-w-3xl">
        <div
          v-if="expensesFailed"
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
        >
          <p class="min-w-0 text-sm text-sand-700">Couldn't load this trip's expenses.</p>
          <AppButton @click="refreshExpenses()">Try again</AppButton>
        </div>
        <div v-else-if="!expenseSummary" role="status" aria-label="Loading expenses">
          <Skeleton variant="block" height="160px" rounded="16px" />
        </div>
        <LazyExpenseTracker
          v-else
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
        <LazyReservationTracker
          :trip-id="tripId"
          :currency-code="trip.currencyCode ?? 'USD'"
          :readonly="isViewer"
          @edit-in-itinerary="handleEditBookingInItinerary"
          @changed="refreshExpenseSummary"
        />
      </div>

      <!-- Team tab -->
      <div v-else-if="activeTab === 'team'" class="mt-8 max-w-3xl space-y-6">
        <LazyTripMembers
          :trip-id="tripId"
          :current-role="trip?._role ?? 'owner'"
          @changed="logRefreshKey++"
        />
        <LazyTripActivityLog :key="logRefreshKey" :trip-id="tripId" />
      </div>

      <!-- Flights tab -->
      <div v-else-if="activeTab === 'flights'" class="mt-8 max-w-3xl space-y-4">
        <h2 class="font-display text-lg text-sand-900">Flights</h2>

        <LazyFlightGlobe v-if="sortedTripFlights.length > 0" :flights="sortedTripFlights" />

        <!-- Add flight form (auto-links to this trip) -->
        <LazyAddFlightForm :trip-id="tripId" @added="refreshFlights" />

        <div
          v-if="flightsError && !tripFlights"
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white p-5"
        >
          <p class="min-w-0 text-sm text-sand-700">Couldn't load this trip's flights.</p>
          <AppButton @click="refreshFlights()">Try again</AppButton>
        </div>
        <SkeletonFlights v-else-if="!tripFlights" />
        <div v-else-if="flightListItems.length" class="space-y-3">
          <template v-for="(item, idx) in flightListItems" :key="idx">
            <LazyFlightCard
              v-if="item.type === 'flight'"
              :flight="item.flight"
              :hide-visa-badge="layoverCoveredFlightIds.has(item.flight.id)"
              @delete="deleteTripFlight"
            />
            <LazyLayoverCard v-else-if="item.type === 'layover'" :layover="item" />
          </template>
        </div>
        <div v-else class="rounded-2xl border border-dashed border-sand-300 p-8 text-center">
          <Icon name="lucide:plane" class="mx-auto h-8 w-8 text-sand-300" />
          <p class="mt-2 text-sm text-sand-600">
            No flights yet. Add a flight above to track it with this trip.
          </p>
        </div>
      </div>
    </div>

    <!-- Trip settings sheet -->
    <LazyTripSettingsSheet
      v-if="panelsLoaded && trip && !isViewer"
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

    <!-- AI dock -->
    <LazyAiDock
      v-if="panelsLoaded && trip && activeTab === 'itinerary' && activeDay && !isViewer"
      ref="aiDockRef"
      v-model:input="aiInput"
      :messages="aiMessages"
      :loading="aiLoading"
      :usage-remaining="aiUsage?.remaining ?? null"
      :has-activities="activeDayHasActivities"
      :day-name="dayLabels[activeDay.id] ?? 'this day'"
      :day-date="dayLabel(activeDay.date)"
      :destination="trip.destination"
      :starters="aiStarters"
      :day-labels="dayLabels"
      :days="trip.days"
      :must-respect="trip.preferences?.mustRespect"
      :ticks="proposalTicks"
      :button-hidden="stayEditorOpen"
      :thinking="thinkingEnabled"
      :thinking-available="aiUsage?.thinkingAvailable ?? false"
      @update:thinking="toggleThinking"
      @submit="handleAiSubmit"
      @apply-proposal="handleAiApplyProposal"
      @dismiss-proposal="handleAiDismissProposal"
      @apply-group="handleAiApplyGroup"
      @dismiss-group="handleAiDismissGroup"
      @undo="handleUndoProposal"
      @tick="(id, keys) => (proposalTicks = { ...proposalTicks, [id]: keys })"
      @cancel="handleAiCancel"
      @fill-gaps="handleQuickFillGaps"
      @optimize-route="handleQuickOptimizeRoute"
      @generate-full="handleGenerateFullItinerary"
      @close="handleAiClose"
      @clear="handleAiClear"
    />

    <LazyGenerateSheet
      v-if="panelsLoaded && trip && !isViewer"
      v-model:rows="outlineRows"
      :open="generateSheetOpen"
      :phase="generatePhase"
      :loading="generateLoading"
      :offer="generateOffer"
      :credits-left="generateCredits"
      :drafts-waiting="emptyDays.length > 0"
      :error-message="generateError"
      :notice-message="generateNotice"
      @close="closeGenerate"
      @start="handleStartOutline"
      @draft="handleDraftDays"
    />

    <!-- Edit modal -->
    <LazyEditActivityModal
      v-if="panelsLoaded"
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
      v-if="panelsLoaded"
      :open="addActivityModal.open"
      :trip-id="tripId"
      :day-id="addActivityModal.dayId"
      :days="sortedDays"
      @added="handleActivityAdded"
      @saved="refreshIdeas()"
      @close="addActivityModal.open = false"
    />
  </div>
</template>
