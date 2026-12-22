<script setup lang="ts">
import type { PlaceResult } from "~/composables/usePlaceSearch"
import type { StayDay, StayFields } from "~/utils/stay-nights"

interface FlightInfo {
  flightNumber: string
  time: string | null
  /** The airport's IANA zone; null shows the viewer's zone. */
  timeZone: string | null
  airport: string | null
}

const props = defineProps<{
  tripId: string
  dayId: string
  days: StayDay[]
  /** Hotel searches rank matches near here first. */
  near?: { lat: number; lng: number } | null
  previousStayName?: string | null
  arrivalFlight?: FlightInfo | null
  departureFlight?: FlightInfo | null
}>()

const emit = defineEmits<{
  updated: []
  focusMap: [point: { lat: number; lng: number }]
  editing: [open: boolean]
}>()

const { withAction, error: toastError } = useToast()

/** A same-day hop leaves before it lands, so list its takeoff first. */
const departsFirst = computed(() => {
  const leave = props.departureFlight?.time
  const land = props.arrivalFlight?.time
  return !!leave && !!land && Date.parse(leave) < Date.parse(land)
})

const sortedDays = computed(() => props.days.toSorted((a, b) => a.dayNumber - b.dayNumber))
const day = computed(() => props.days.find((d) => d.id === props.dayId))
const stay = computed(() => (day.value?.accommodationName ? day.value : null))
const run = computed(() => stayRun(props.days, props.dayId))

const isEditing = ref(false)
const isSaving = ref(false)
const isRemoving = ref(false)
const problem = ref("")
const picked = ref<StayFields | null>(null)
const nights = ref(1)
const search = ref<{ focus: () => void } | null>(null)
const nightsHeading = ref<HTMLElement | null>(null)
const editor = ref<HTMLElement | null>(null)
const opener = ref<HTMLElement | null>(null)

const sameHotel = computed(
  () => !!stay.value && picked.value?.accommodationName === stay.value.accommodationName,
)

/** Editing the hotel already set works on all of its nights, not only from the open day. */
const firstNight = computed(() => {
  const id = sameHotel.value ? run.value[0] : props.dayId
  return sortedDays.value.findIndex((d) => d.id === id)
})
const maxNights = computed(() => sortedDays.value.length - Math.max(firstNight.value, 0))
const targetIds = computed(() =>
  sortedDays.value.slice(firstNight.value, firstNight.value + nights.value).map((d) => d.id),
)
const droppedIds = computed(() =>
  sameHotel.value ? run.value.filter((id) => !targetIds.value.includes(id)) : [],
)
const replaced = computed(() =>
  replacedStays(props.days, targetIds.value, picked.value?.accommodationName ?? ""),
)

const nightsWord = (count: number) => `${count} ${count === 1 ? "night" : "nights"}`

async function openEditor() {
  problem.value = ""
  isRemoving.value = false
  isEditing.value = true
  picked.value = stay.value
  nights.value = Math.max(run.value.length, 1)
  await focusStep()
  // On a phone the matches would otherwise open behind the tab bar.
  editor.value?.scrollIntoView({ block: "start" })
}

async function focusStep() {
  await nextTick()
  if (picked.value) nightsHeading.value?.focus({ preventScroll: true })
  else search.value?.focus()
}

async function close() {
  isEditing.value = false
  await nextTick()
  opener.value?.focus()
}

function onEscape(event: KeyboardEvent) {
  if (!event.defaultPrevented && !isSaving.value) close()
}

watch(isEditing, (open) => emit("editing", open))
watch(
  () => props.dayId,
  () => {
    isEditing.value = false
  },
)

async function pick(place: PlaceResult) {
  picked.value = {
    accommodationName: place.name,
    accommodationPlaceId: place.placeId,
    accommodationAddress: place.formattedAddress ?? null,
    accommodationLat: place.lat,
    accommodationLng: place.lng,
  }
  nights.value = sameHotel.value
    ? run.value.length
    : Math.max(freeNights(props.days, props.dayId).length, 1)
  problem.value = ""
  await focusStep()
}

async function changeHotel() {
  picked.value = null
  isRemoving.value = false
  problem.value = ""
  await focusStep()
}

function putStay(dayIds: string[], fields: StayFields) {
  return $fetch(`/api/trips/${props.tripId}/accommodation/range`, {
    method: "PUT",
    body: {
      dayIds,
      accommodationName: fields.accommodationName,
      accommodationPlaceId: fields.accommodationPlaceId,
      accommodationAddress: fields.accommodationAddress,
      accommodationLat: fields.accommodationLat,
      accommodationLng: fields.accommodationLng,
    },
  })
}

const NO_STAY: StayFields = {
  accommodationName: null,
  accommodationPlaceId: null,
  accommodationAddress: null,
  accommodationLat: null,
  accommodationLng: null,
}

async function change(steps: { dayIds: string[]; fields: StayFields }[], done: string) {
  const work = steps.filter((s) => s.dayIds.length)
  const before = stayGroups(
    props.days,
    work.flatMap((s) => s.dayIds),
  )
  isSaving.value = true
  problem.value = ""
  const result = await runStaySteps(
    work,
    (step) => putStay(step.dayIds, step.fields),
    () => putBack(before),
  )
  isSaving.value = false
  emit("updated")
  if (result === "saved") {
    await close()
    withAction(done, { label: "Undo", onClick: () => undo(before) })
    return
  }
  problem.value =
    result === "partial"
      ? "Only part of that saved. Check which nights have a stay, then try again."
      : "That didn't save. Check your connection and try again."
}

async function putBack(before: ReturnType<typeof stayGroups>) {
  for (const { dayIds, ...fields } of before) await putStay(dayIds, fields)
}

async function undo(before: ReturnType<typeof stayGroups>) {
  try {
    await putBack(before)
  } catch (e: unknown) {
    console.error("Failed to undo the stay change:", e)
    toastError("Couldn't put the stay back. Set it again from the day.")
  } finally {
    emit("updated")
  }
}

function save() {
  if (!picked.value) return
  return change(
    [
      { dayIds: droppedIds.value, fields: NO_STAY },
      { dayIds: targetIds.value, fields: picked.value },
    ],
    `${picked.value.accommodationName} set for ${nightsWord(nights.value)}`,
  )
}

function remove(dayIds: string[]) {
  return change(
    [{ dayIds, fields: NO_STAY }],
    `${stay.value?.accommodationName} removed from ${nightsWord(dayIds.length)}`,
  )
}

function askRemove() {
  if (run.value.length > 1) isRemoving.value = true
  else remove([props.dayId])
}

function showOnMap() {
  const { accommodationLat: lat, accommodationLng: lng } = stay.value ?? NO_STAY
  if (lat != null && lng != null) emit("focusMap", { lat, lng })
}

const mapsUrl = computed(() => {
  const s = stay.value
  if (!s) return ""
  const query =
    s.accommodationLat != null && s.accommodationLng != null
      ? `${s.accommodationLat},${s.accommodationLng}`
      : (s.accommodationAddress ?? s.accommodationName ?? "")
  const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  return s.accommodationPlaceId ? `${base}&query_place_id=${s.accommodationPlaceId}` : base
})

onBeforeUnmount(() => {
  if (isEditing.value) emit("editing", false)
})

defineExpose({ openEditor })
</script>

<template>
  <section aria-label="Stay">
    <div v-if="!isEditing" class="flex items-center gap-3">
      <Icon name="lucide:bed-double" class="h-4 w-4 shrink-0 text-ocean-600" />
      <div class="min-w-0 flex-1">
        <template v-if="stay">
          <button
            v-if="stay.accommodationLat != null && stay.accommodationLng != null"
            type="button"
            class="hidden max-w-full truncate rounded text-left text-sm font-medium text-sand-900 hover:underline focus-ring lg:block"
            @click="showOnMap"
          >
            {{ stay.accommodationName }}
          </button>
          <a
            :href="mapsUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="block truncate rounded py-1 text-sm font-medium text-sand-900 hover:underline focus-ring"
            :class="{ 'lg:hidden': stay.accommodationLat != null && stay.accommodationLng != null }"
          >
            {{ stay.accommodationName }}
            <Icon name="lucide:external-link" class="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
            <span class="sr-only">(opens Google Maps)</span>
          </a>
          <p v-if="run.length > 1" class="text-sm text-sand-600">
            Night {{ run.indexOf(dayId) + 1 }} of {{ run.length }}
          </p>
        </template>
        <p v-else class="text-sm text-sand-600">
          <template v-if="previousStayName"
            >No stay tonight. Last night: {{ previousStayName }}</template
          >
          <template v-else>No stay set for tonight</template>
        </p>
      </div>
      <button
        ref="opener"
        type="button"
        class="shrink-0 min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50"
        @click="openEditor"
      >
        {{ stay ? "Edit" : "Set stay" }}
        <span class="sr-only">{{ stay ? "stay" : "" }}</span>
      </button>
    </div>

    <div
      v-else
      ref="editor"
      class="scroll-mt-24 space-y-3 rounded-2xl border border-sand-200 bg-white p-4"
      @keydown.esc="onEscape"
    >
      <div class="flex items-center justify-between gap-3">
        <h3
          ref="nightsHeading"
          tabindex="-1"
          class="min-w-0 text-base font-semibold text-sand-900 outline-none"
        >
          {{ picked ? picked.accommodationName : "Where are you staying?" }}
        </h3>
        <button
          type="button"
          class="shrink-0 min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50"
          :disabled="isSaving"
          @click="close"
        >
          Cancel
        </button>
      </div>

      <PlaceSearchInput
        v-if="!picked"
        ref="search"
        :near="near"
        placeholder="Hotel, hostel or address"
        @select="pick"
      />

      <template v-else>
        <p v-if="picked.accommodationAddress" class="text-sm text-sand-600">
          {{ picked.accommodationAddress }}
        </p>
        <button
          type="button"
          class="-ml-3 min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50"
          :disabled="isSaving"
          @click="changeHotel"
        >
          Change hotel
        </button>

        <div>
          <div class="flex items-center gap-3">
            <button
              type="button"
              class="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-sand-300 bg-white text-sand-700 hover:bg-sand-50 disabled:cursor-not-allowed disabled:opacity-40 focus-ring"
              :disabled="nights <= 1 || isSaving"
              aria-label="One night fewer"
              @click="nights--"
            >
              <Icon name="lucide:minus" class="h-4 w-4" />
            </button>
            <span class="min-w-16 text-center text-sm font-medium text-sand-900">
              {{ nightsWord(nights) }}
            </span>
            <button
              type="button"
              class="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-sand-300 bg-white text-sand-700 hover:bg-sand-50 disabled:cursor-not-allowed disabled:opacity-40 focus-ring"
              :disabled="nights >= maxNights || isSaving"
              aria-label="One night more"
              @click="nights++"
            >
              <Icon name="lucide:plus" class="h-4 w-4" />
            </button>
          </div>
          <div aria-live="polite" class="mt-2 space-y-1 text-sm text-sand-700">
            <p>{{ nightsLabel(days, targetIds) }}</p>
            <p v-if="replaced.length" class="font-medium text-sand-900">
              Replaces {{ replaced.join(" and ") }} on those nights
            </p>
          </div>
        </div>

        <div
          v-if="isRemoving"
          class="flex flex-wrap items-center gap-2 border-t border-sand-200 pt-3"
          role="group"
          aria-label="Which nights to remove"
        >
          <p class="w-full text-sm text-sand-700">Remove {{ stay?.accommodationName }} from</p>
          <button
            type="button"
            class="min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50 border border-sand-300"
            :disabled="isSaving"
            @click="remove([dayId])"
          >
            {{ nightsLabel(days, [dayId]).replace("Night of ", "") }} only
          </button>
          <button
            type="button"
            class="min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50 border border-sand-300"
            :disabled="isSaving"
            @click="remove(run)"
          >
            All {{ nightsWord(run.length) }}
          </button>
          <button
            type="button"
            class="min-h-11 rounded-lg px-3 text-sm font-medium text-sand-700 hover:bg-sand-100 focus-ring disabled:opacity-50"
            :disabled="isSaving"
            @click="isRemoving = false"
          >
            Keep
          </button>
        </div>
        <div v-else class="flex items-center justify-between gap-3 border-t border-sand-200 pt-3">
          <button
            v-if="sameHotel"
            type="button"
            class="-ml-3 min-h-11 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 focus-ring disabled:opacity-50"
            :disabled="isSaving"
            @click="askRemove"
          >
            Remove stay
          </button>
          <button
            type="button"
            class="ml-auto min-h-11 rounded-xl bg-cta px-4 text-sm font-medium text-white hover:bg-cta-hover focus-ring disabled:opacity-50"
            :disabled="isSaving"
            @click="save"
          >
            {{ isSaving ? "Saving…" : "Save stay" }}
          </button>
        </div>
      </template>
      <p v-if="problem" role="alert" class="text-sm text-red-700">{{ problem }}</p>
    </div>

    <div v-if="arrivalFlight || departureFlight" class="flex flex-col">
      <p v-if="arrivalFlight" class="mt-1.5 text-sm text-sand-600">
        <Icon name="lucide:plane-landing" class="mr-1 inline h-3 w-3 align-[-2px]" />
        Arriving on
        <span class="font-medium text-sand-800">{{ arrivalFlight.flightNumber }}</span>
        <template v-if="arrivalFlight.time">
          at
          <NuxtTime
            :datetime="arrivalFlight.time"
            :time-zone="arrivalFlight.timeZone ?? undefined"
            locale="en-US"
            hour="2-digit"
            minute="2-digit"
            :hour12="false"
            class="tabular-nums"
          />
        </template>
        <template v-if="arrivalFlight.airport"> · {{ arrivalFlight.airport }}</template>
      </p>
      <p
        v-if="departureFlight"
        class="mt-1.5 text-sm text-sand-600"
        :class="{ 'order-first': departsFirst }"
      >
        <Icon name="lucide:plane-takeoff" class="mr-1 inline h-3 w-3 align-[-2px]" />
        Departing on
        <span class="font-medium text-sand-800">{{ departureFlight.flightNumber }}</span>
        <template v-if="departureFlight.time">
          at
          <NuxtTime
            :datetime="departureFlight.time"
            :time-zone="departureFlight.timeZone ?? undefined"
            locale="en-US"
            hour="2-digit"
            minute="2-digit"
            :hour12="false"
            class="tabular-nums"
          />
        </template>
        <template v-if="departureFlight.airport"> · {{ departureFlight.airport }}</template>
      </p>
    </div>
  </section>
</template>
