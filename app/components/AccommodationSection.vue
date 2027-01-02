<script setup lang="ts">
import type { PlaceResult } from "~/composables/usePlaceSearch"
import type { FlightInfo } from "~/utils/day-flights"
import type { StayDay, StayFields } from "~/utils/stay-nights"

const props = defineProps<{
  tripId: string
  dayId: string
  days: StayDay[]
  /** Hotel searches rank matches near here first. */
  near?: { lat: number; lng: number } | null
  previousStayName?: string | null
  arrivalFlight?: FlightInfo | null
  departureFlight?: FlightInfo | null
  readonly?: boolean
}>()

const emit = defineEmits<{
  updated: []
  focusMap: [point: { lat: number; lng: number }]
  editing: [open: boolean]
}>()

const TILE =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sand-200 text-sand-800"

const { withAction, error: toastError } = useToast()

const flights = computed(() => dayFlights(props.arrivalFlight, props.departureFlight))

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
const opener = ref<{ focus: () => void } | null>(null)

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
  <section aria-label="Stay and flights" class="space-y-3">
    <div
      v-if="flights.length || !isEditing"
      class="divide-y divide-sand-200 rounded-2xl border border-sand-200 bg-white"
    >
      <div
        v-for="flight in flights"
        :key="flight.kind"
        class="flex min-h-16 items-center gap-3 px-4 py-3.5 lg:py-2.5"
      >
        <span :class="TILE"><Icon :name="flight.icon" class="h-5 w-5" /></span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-base font-semibold text-sand-900">{{ flight.title }}</p>
          <p class="text-sm text-sand-700">Flight {{ flight.flightNumber }}</p>
        </div>
        <NuxtTime
          v-if="flight.time"
          :datetime="flight.time"
          :time-zone="flight.timeZone ?? undefined"
          locale="en-US"
          hour="numeric"
          minute="2-digit"
          class="shrink-0 text-base font-semibold whitespace-nowrap text-sand-900 tabular-nums"
        />
      </div>
      <div v-if="!isEditing" class="flex min-h-16 items-center gap-3 px-4 py-3.5 lg:py-2.5">
        <span :class="TILE"><Icon name="lucide:bed-double" class="h-5 w-5" /></span>
        <div class="min-w-0 flex-1">
          <template v-if="stay">
            <button
              v-if="stay.accommodationLat != null && stay.accommodationLng != null"
              type="button"
              class="hidden max-w-full truncate rounded text-left text-base font-semibold text-sand-900 hover:underline focus-ring lg:block"
              @click="showOnMap"
            >
              {{ stay.accommodationName }}
            </button>
            <a
              :href="mapsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="block truncate rounded text-base font-semibold text-sand-900 hover:underline focus-ring"
              :class="{
                'lg:hidden': stay.accommodationLat != null && stay.accommodationLng != null,
              }"
            >
              {{ stay.accommodationName }}
              <Icon name="lucide:external-link" class="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
              <span class="sr-only">(opens Google Maps)</span>
            </a>
            <p v-if="run.length > 1" class="text-sm text-sand-700">
              Night {{ run.indexOf(dayId) + 1 }} of {{ run.length }}
            </p>
          </template>
          <p v-else class="text-sm text-sand-700">
            <template v-if="previousStayName"
              >No stay tonight. Last night: {{ previousStayName }}</template
            >
            <template v-else>No stay set for tonight</template>
          </p>
        </div>
        <AppButton
          v-if="!readonly"
          ref="opener"
          look="quiet"
          class="-mr-4 shrink-0"
          @click="openEditor"
        >
          {{ stay ? "Edit" : "Set stay" }}
          <span class="sr-only">{{ stay ? "stay" : "" }}</span>
        </AppButton>
      </div>
    </div>

    <div
      v-if="isEditing"
      ref="editor"
      class="scroll-mt-[calc(var(--app-header-offset,5rem)+1rem)] space-y-3 rounded-2xl border border-sand-200 bg-white p-4"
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
        <AppButton look="quiet" class="shrink-0" :disabled="isSaving" @click="close">
          Cancel
        </AppButton>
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
        <AppButton look="quiet" class="-ml-4" :disabled="isSaving" @click="changeHotel">
          Change hotel
        </AppButton>

        <div>
          <div class="flex items-center gap-3">
            <AppButton
              icon="lucide:minus"
              :disabled="nights <= 1 || isSaving"
              label="One night fewer"
              @click="nights--"
            />
            <span class="min-w-16 text-center text-sm font-medium text-sand-900">
              {{ nightsWord(nights) }}
            </span>
            <AppButton
              icon="lucide:plus"
              :disabled="nights >= maxNights || isSaving"
              label="One night more"
              @click="nights++"
            />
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
          <AppButton :disabled="isSaving" @click="remove([dayId])">
            {{ nightsLabel(days, [dayId]).replace("Night of ", "") }} only
          </AppButton>
          <AppButton :disabled="isSaving" @click="remove(run)">
            All {{ nightsWord(run.length) }}
          </AppButton>
          <AppButton look="quiet" :disabled="isSaving" @click="isRemoving = false">
            Keep
          </AppButton>
        </div>
        <div v-else class="flex items-center justify-between gap-3 border-t border-sand-200 pt-3">
          <AppButton
            v-if="sameHotel"
            look="quiet-danger"
            class="-ml-4"
            :disabled="isSaving"
            @click="askRemove"
          >
            Remove stay
          </AppButton>
          <AppButton
            look="primary"
            class="ml-auto"
            :loading="isSaving"
            loading-text="Saving…"
            @click="save"
          >
            Save stay
          </AppButton>
        </div>
      </template>
      <p v-if="problem" role="alert" class="text-sm text-red-700">{{ problem }}</p>
    </div>
  </section>
</template>
