<script setup lang="ts">
import type { FetchError } from "ofetch"
import type { PlaceResult } from "~/composables/usePlaceSearch"
import type { TripActivity, TripDay, TripTravelSegment } from "~/types/trip"
import type { StopForm, StopFormCheck } from "~/utils/edit-activity"

const props = defineProps<{
  open: boolean
  tripId: string
  /** The day the sheet opens on. The traveler can change it. */
  dayId: string
  days: TripDay[]
}>()

const emit = defineEmits<{
  added: [payload: { activity: TripActivity; segments: TripTravelSegment[]; dayId: string }]
  saved: []
  close: []
}>()

type RowState =
  | { step: "adding" | "saving" }
  | { step: "done"; text: string }
  | { step: "failed"; text: string }

const TYPES = [
  { value: "attraction", label: "Sight or activity" },
  { value: "restaurant", label: "Food or drink" },
  { value: "hotel", label: "Hotel" },
  { value: "transport", label: "Transport" },
  { value: "shopping", label: "Shopping" },
  { value: "entertainment", label: "Entertainment" },
]
const BLANK: StopForm = {
  name: "",
  dayId: "",
  time: "",
  duration: "",
  description: "",
  cost: "",
  notes: "",
  pinned: false,
}

const toDayId = ref(props.dayId)
const { query, results, status, retry } = usePlaceSearch(() =>
  searchNear(props.days, toDayId.value),
)
const rows = ref<Record<string, RowState>>({})

const writingOwn = ref(false)
const own = ref<StopForm>({ ...BLANK })
const ownType = ref("attraction")
const ownSaving = ref(false)
const ownFailure = ref("")
const problem = ref<Extract<StopFormCheck, { ok: false }> | null>(null)
const lastAdded = ref("")

const uid = useId()
const dialogRef = ref<HTMLElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)

let ownAsOpened = ""
const ownAsTyped = () => JSON.stringify([own.value, ownType.value])
const { asking, tryClose, keep, discard } = useCloseGuard({
  isDirty: () => writingOwn.value && ownAsTyped() !== ownAsOpened,
  isSaving: () => ownSaving.value,
  close: () => emit("close"),
})

useModalA11y(dialogRef, {
  isOpen: () => props.open,
  onClose: () => tryClose("escape"),
})
useBodyScrollLock(() => props.open)

const dayName = computed(() => {
  const day = props.days.find((d) => d.id === toDayId.value)
  return day ? dayLabel(day.date) : "this day"
})
const typed = computed(() => query.value.trim())

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    toDayId.value = props.dayId
    query.value = ""
    results.value = []
    status.value = "idle"
    rows.value = {}
    lastAdded.value = ""
    writingOwn.value = false
    own.value = { ...BLANK }
    ownType.value = "attraction"
    asking.value = false
    await nextTick()
    searchRef.value?.focus()
  },
  { immediate: true },
)

// The same place can go on two days, so what was added to one says nothing about the next.
watch(toDayId, () => {
  rows.value = {}
  lastAdded.value = ""
})

function reasonFrom(e: unknown, fallback: string) {
  const { data } = e as FetchError<{ message?: string }>
  return humanMessage(data?.message, fallback)
}

async function postStop(body: Record<string, unknown> & { itineraryDayId: string }) {
  const result = await $fetch<{ activity: TripActivity; segments: TripTravelSegment[] }>(
    `/api/trips/${props.tripId}/activities`,
    { method: "POST", body },
  )
  emit("added", { ...result, dayId: body.itineraryDayId })
}

async function runRow(
  place: PlaceResult,
  step: "adding" | "saving",
  work: () => Promise<unknown>,
  done: string,
  failed: string,
) {
  // A day change replaces `rows`; a late reply then belongs to the list that is gone.
  const current = rows.value
  current[place.placeId] = { step }
  await focusRow(place.placeId)
  try {
    await work()
    current[place.placeId] = { step: "done", text: done }
  } catch (e: unknown) {
    console.error("Failed to add a place:", e)
    current[place.placeId] = { step: "failed", text: reasonFrom(e, failed) }
  }
}

// The pressed button is about to be replaced by its result; keep the keyboard in the row.
async function focusRow(placeId: string) {
  await nextTick()
  document.getElementById(`${uid}-row-${placeId}`)?.focus()
}

function addPlace(place: PlaceResult) {
  const dayId = toDayId.value
  return runRow(
    place,
    "adding",
    () => postStop(stopFromPlace(place, dayId)),
    `Added to ${dayName.value}`,
    "Couldn't add this place. Please try again.",
  )
}

function savePlace(place: PlaceResult) {
  return runRow(
    place,
    "saving",
    async () => {
      await $fetch(`/api/trips/${props.tripId}/ideas`, {
        method: "POST",
        body: ideaFromPlace(place),
      })
      emit("saved")
    },
    "Saved for later",
    "Couldn't save this place. Please try again.",
  )
}

async function openOwn() {
  own.value = { ...BLANK, name: typed.value }
  ownAsOpened = ownAsTyped()
  problem.value = null
  ownFailure.value = ""
  lastAdded.value = ""
  writingOwn.value = true
  await nextTick()
  document.getElementById(`${uid}-name`)?.focus()
}

async function backToSearch() {
  writingOwn.value = false
  await nextTick()
  searchRef.value?.focus()
}

async function addOwn() {
  if (ownSaving.value) return
  const check = checkStopForm(BLANK, own.value)
  problem.value = check.ok ? null : check
  ownFailure.value = ""
  if (!check.ok) {
    await nextTick()
    document.getElementById(`${uid}-${check.field}`)?.focus()
    return
  }
  const { name, suggestedTime, estimatedDurationMinutes } = check.changes
  const added = `${name} added to ${dayName.value}`
  ownSaving.value = true
  try {
    await postStop({
      itineraryDayId: toDayId.value,
      name,
      type: ownType.value,
      ...(suggestedTime && { suggestedTime }),
      ...(estimatedDurationMinutes && { estimatedDurationMinutes }),
    })
    query.value = ""
    lastAdded.value = added
    await backToSearch()
  } catch (e: unknown) {
    console.error("Failed to add a stop:", e)
    ownFailure.value = reasonFrom(e, "Couldn't add this stop. Please try again.")
  } finally {
    ownSaving.value = false
  }
}

const fieldClass =
  "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 bg-white px-3 py-2 text-base text-sand-900 sm:text-sm input-focus"
const labelClass = "block text-sm font-medium text-sand-700"
const quietButton =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-sand-300 px-4 text-sm font-medium text-sand-700 hover:bg-sand-50 focus-ring"
const mainButton =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white hover:bg-cta-hover disabled:opacity-50 focus-ring"
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4"
    >
      <div class="fixed inset-0 bg-black/40" @mousedown.prevent @click="tryClose('backdrop')" />
      <!-- A fixed height, so the search field stays put as results come and go. -->
      <div
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${uid}-title`"
        tabindex="-1"
        class="relative z-10 flex h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl sm:h-[min(40rem,calc(100dvh-2rem))] sm:rounded-2xl"
      >
        <div class="space-y-3 px-5 pt-5 sm:px-6">
          <h2 :id="`${uid}-title`" class="font-display text-lg text-sand-900">
            {{ writingOwn ? "Add your own stop" : "Add a place" }}
          </h2>
          <div v-if="days.length > 1">
            <label :for="`${uid}-day`" :class="labelClass">Add to</label>
            <select :id="`${uid}-day`" v-model="toDayId" :disabled="ownSaving" :class="fieldClass">
              <option v-for="d in days" :key="d.id" :value="d.id">{{ dayLabel(d.date) }}</option>
            </select>
          </div>
        </div>

        <template v-if="!writingOwn">
          <div class="px-5 pt-3 sm:px-6">
            <label :for="`${uid}-search`" :class="labelClass">Search for a place</label>
            <div class="relative">
              <Icon
                name="lucide:search"
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sand-500"
              />
              <input
                :id="`${uid}-search`"
                ref="searchRef"
                v-model="query"
                type="search"
                enterkeyhint="search"
                autocomplete="off"
                placeholder="A name, like Senso-ji, or ramen"
                :class="fieldClass"
                class="pl-9"
              />
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-3 sm:px-6">
            <p role="status" class="text-sm text-sand-600">
              <span v-if="lastAdded" class="flex items-center gap-1.5 py-2 text-sand-900">
                <Icon name="lucide:check" class="h-4 w-4 shrink-0 text-green-700" />
                <span class="min-w-0">{{ lastAdded }}</span>
              </span>
              <span v-if="status === 'searching'" class="flex items-center gap-2 py-2">
                <Icon name="lucide:loader" class="h-4 w-4 animate-spin" />
                Searching…
              </span>
              <span v-else-if="status === 'done' && !results.length" class="block py-2">
                No match for "{{ typed }}".
              </span>
              <span v-else-if="status === 'failed'" class="block py-2">
                The search didn't work. Check your connection and try again.
              </span>
            </p>

            <button v-if="status === 'failed'" type="button" :class="quietButton" @click="retry">
              <Icon name="lucide:rotate-cw" class="h-4 w-4" />
              Try again
            </button>

            <ul v-if="results.length" class="divide-y divide-sand-100">
              <li
                v-for="place in results"
                :id="`${uid}-row-${place.placeId}`"
                :key="place.placeId"
                tabindex="-1"
                class="py-3 outline-none"
              >
                <p class="text-base font-medium text-sand-900 sm:text-sm">{{ place.name }}</p>
                <p v-if="place.formattedAddress" class="mt-0.5 text-sm text-sand-600">
                  {{ place.formattedAddress }}
                </p>
                <div role="status">
                  <template v-for="row in [rows[place.placeId]]" :key="row?.step ?? 'new'">
                    <p v-if="row?.step === 'failed'" class="mt-1 text-sm text-red-700">
                      {{ row.text }}
                    </p>
                    <p
                      v-else-if="row"
                      class="flex min-h-11 items-center gap-1.5 text-sm text-sand-900"
                    >
                      <Icon
                        :name="row.step === 'done' ? 'lucide:check' : 'lucide:loader'"
                        class="h-4 w-4 shrink-0"
                        :class="row.step === 'done' ? 'text-green-700' : 'animate-spin'"
                      />
                      {{
                        row.step === "done"
                          ? row.text
                          : row.step === "adding"
                            ? "Adding…"
                            : "Saving…"
                      }}
                    </p>
                  </template>
                </div>
                <div
                  v-if="!rows[place.placeId] || rows[place.placeId]?.step === 'failed'"
                  class="mt-2 flex flex-wrap gap-2"
                >
                  <button
                    type="button"
                    :class="mainButton"
                    :aria-label="`Add ${place.name} to ${dayName}`"
                    @click="addPlace(place)"
                  >
                    <Icon name="lucide:plus" class="h-4 w-4" />
                    Add
                  </button>
                  <button
                    type="button"
                    :class="quietButton"
                    :aria-label="`Save ${place.name} for later`"
                    @click="savePlace(place)"
                  >
                    Save for later
                  </button>
                </div>
              </li>
            </ul>

            <button
              v-if="status !== 'searching'"
              type="button"
              class="-ml-2 mt-1 flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-2 text-left text-sm font-medium text-sand-700 hover:bg-sand-50 focus-ring"
              @click="openOwn"
            >
              <Icon name="lucide:pencil" class="h-4 w-4 shrink-0" />
              <span class="min-w-0 break-words">
                {{
                  status === "done" && !results.length
                    ? `Add "${typed}" yourself`
                    : "Add your own stop"
                }}
              </span>
            </button>
          </div>

          <div
            class="flex justify-end border-t border-sand-100 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6"
          >
            <button type="button" :class="quietButton" @click="emit('close')">Done</button>
          </div>
        </template>

        <form v-else class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="addOwn">
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
            <p class="text-sm text-sand-600">
              For things that aren't on the map, like a nap or a friend's place.
            </p>
            <div>
              <label :for="`${uid}-name`" :class="labelClass">Name</label>
              <input
                :id="`${uid}-name`"
                v-model="own.name"
                type="text"
                :class="fieldClass"
                :aria-invalid="problem?.field === 'name'"
                :aria-describedby="problem?.field === 'name' ? `${uid}-problem` : undefined"
              />
              <p
                v-if="problem?.field === 'name'"
                :id="`${uid}-problem`"
                class="mt-1 text-sm text-red-700"
              >
                {{ problem.message }}
              </p>
            </div>
            <div>
              <label :for="`${uid}-type`" :class="labelClass">Type</label>
              <select :id="`${uid}-type`" v-model="ownType" :class="fieldClass">
                <option v-for="t in TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-4">
              <div class="min-w-0">
                <label :for="`${uid}-time`" :class="labelClass">Start time</label>
                <input :id="`${uid}-time`" v-model="own.time" type="time" :class="fieldClass" />
              </div>
              <div class="min-w-0">
                <label :for="`${uid}-duration`" :class="labelClass">Minutes there</label>
                <input
                  :id="`${uid}-duration`"
                  v-model.number="own.duration"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  step="1"
                  :class="fieldClass"
                  :aria-invalid="problem?.field === 'duration'"
                  :aria-describedby="problem?.field === 'duration' ? `${uid}-problem` : undefined"
                />
                <p
                  v-if="problem?.field === 'duration'"
                  :id="`${uid}-problem`"
                  class="mt-1 text-sm text-red-700"
                >
                  {{ problem.message }}
                </p>
              </div>
            </div>
            <p v-if="ownFailure" role="alert" class="text-sm text-red-700">{{ ownFailure }}</p>
          </div>

          <UnsavedBar v-if="asking" @keep="keep" @discard="discard" />
          <div
            v-else
            class="flex justify-end gap-3 border-t border-sand-100 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6"
          >
            <button type="button" :class="quietButton" @click="backToSearch">Back to search</button>
            <button type="submit" :disabled="ownSaving" :class="mainButton">
              <Icon v-if="ownSaving" name="lucide:loader" class="h-4 w-4 animate-spin" />
              {{ ownSaving ? "Adding…" : "Add stop" }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
