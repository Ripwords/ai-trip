<script setup lang="ts">
import type { TripActivity } from "~/types/trip"
import type { StopForm, StopFormCheck } from "~/utils/edit-activity"

const props = defineProps<{
  activity: TripActivity | null
  open: boolean
  /** The day the stop is on now. */
  dayId: string
  days: { id: string; date: string }[]
  /** Open with the cursor on the time, when that is what was tapped. */
  focusTime?: boolean
  currencyCode?: string
  saving?: boolean
}>()

const emit = defineEmits<{
  save: [
    change: { changes: Extract<StopFormCheck, { ok: true }>["changes"]; toDayId: string | null },
  ]
  close: []
}>()

const { symbol: currencySymbol, code: currencyCodeResolved } = useCurrencyFormat(
  () => props.currencyCode,
)
const symbolText = computed(() => currencySymbol())
const openingHours = computed(() => props.activity?.openingHours ?? [])

const EMPTY: StopForm = {
  name: "",
  dayId: "",
  time: "",
  duration: "",
  description: "",
  cost: "",
  notes: "",
  pinned: false,
}
const saved = ref<StopForm>({ ...EMPTY })
const form = ref<StopForm>({ ...EMPTY })
const problem = ref<Extract<StopFormCheck, { ok: false }> | null>(null)
const moreOpen = ref(false)

const uid = useId()
const dialogRef = ref<HTMLElement | null>(null)
const titleRef = ref<HTMLElement | null>(null)
const timeRef = ref<HTMLInputElement | null>(null)

const { asking, tryClose, keep, discard } = useCloseGuard({
  isDirty: () => JSON.stringify(form.value) !== JSON.stringify(saved.value),
  isSaving: () => props.saving,
  close: () => emit("close"),
})

useModalA11y(dialogRef, {
  isOpen: () => props.open,
  onClose: () => tryClose("escape"),
})
useBodyScrollLock(() => props.open)

// Every opening starts from the saved stop, so a cancelled edit is forgotten.
watch(
  () => props.open,
  async (open) => {
    if (!open || !props.activity) return
    saved.value = stopForm(props.activity, props.dayId)
    form.value = { ...saved.value }
    problem.value = null
    moreOpen.value = false
    asking.value = false
    await nextTick()
    // The title, not the first field: a phone would cover the sheet with its keyboard.
    ;(props.focusTime ? timeRef.value : titleRef.value)?.focus()
  },
  { immediate: true },
)

async function handleSave() {
  const check = checkStopForm(saved.value, form.value)
  if (check.ok) {
    emit("save", { changes: check.changes, toDayId: check.toDayId })
    return
  }
  problem.value = check
  if (check.field === "cost") moreOpen.value = true
  await nextTick()
  document.getElementById(`${uid}-${check.field}`)?.focus()
}

const fieldClass =
  "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 bg-white px-3 py-2 text-base text-sand-900 sm:text-sm input-focus"
const labelClass = "block text-sm font-medium text-sand-700"
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4"
    >
      <div class="fixed inset-0 bg-black/40" @mousedown.prevent @click="tryClose('backdrop')" />
      <div
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${uid}-title`"
        tabindex="-1"
        class="relative z-10 flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
      >
        <h2
          :id="`${uid}-title`"
          ref="titleRef"
          tabindex="-1"
          class="px-5 pt-5 font-display text-lg text-sand-900 outline-none sm:px-6"
        >
          Edit stop
        </h2>

        <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="handleSave">
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
            <div>
              <label :for="`${uid}-name`" :class="labelClass">Name</label>
              <input
                :id="`${uid}-name`"
                v-model="form.name"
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

            <div v-if="days.length > 1">
              <label :for="`${uid}-day`" :class="labelClass">Day</label>
              <select :id="`${uid}-day`" v-model="form.dayId" :class="fieldClass">
                <option v-for="d in days" :key="d.id" :value="d.id">{{ dayLabel(d.date) }}</option>
              </select>
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div class="min-w-0">
                <label :for="`${uid}-time`" :class="labelClass">Start time</label>
                <input
                  :id="`${uid}-time`"
                  ref="timeRef"
                  v-model="form.time"
                  type="time"
                  :class="fieldClass"
                />
              </div>
              <div class="min-w-0">
                <label :for="`${uid}-duration`" :class="labelClass">Minutes there</label>
                <input
                  :id="`${uid}-duration`"
                  v-model.number="form.duration"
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

            <div>
              <label :for="`${uid}-notes`" :class="labelClass">Notes</label>
              <textarea
                :id="`${uid}-notes`"
                v-model="form.notes"
                rows="2"
                placeholder="Booking number, what to order, who to meet"
                :class="fieldClass"
              />
            </div>

            <label class="flex min-h-11 cursor-pointer items-center gap-3">
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium text-sand-900">Pin this stop</span>
                <span :id="`${uid}-pin`" class="block text-sm text-sand-600">
                  AI can't move or remove it.
                </span>
              </span>
              <input
                v-model="form.pinned"
                type="checkbox"
                role="switch"
                class="peer sr-only"
                :aria-describedby="`${uid}-pin`"
              />
              <span
                aria-hidden="true"
                class="flex h-7 w-12 shrink-0 items-center rounded-full bg-sand-300 p-1 transition-colors after:h-5 after:w-5 after:rounded-full after:bg-stone-50 after:shadow-sm after:transition-transform after:content-[''] peer-checked:bg-cta peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-terra-500 peer-focus-visible:ring-offset-2"
              />
            </label>

            <div>
              <button
                type="button"
                class="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-sand-700 hover:bg-sand-50 focus-ring"
                :aria-expanded="moreOpen"
                :aria-controls="`${uid}-more`"
                @click="moreOpen = !moreOpen"
              >
                <Icon
                  name="lucide:chevron-right"
                  class="h-4 w-4 transition"
                  :class="moreOpen ? 'rotate-90' : ''"
                />
                More details
              </button>
              <div v-show="moreOpen" :id="`${uid}-more`" class="mt-2 space-y-4">
                <div>
                  <label :for="`${uid}-description`" :class="labelClass">Description</label>
                  <textarea
                    :id="`${uid}-description`"
                    v-model="form.description"
                    rows="3"
                    :class="fieldClass"
                  />
                </div>
                <!-- Actual spend comes from linked expenses (#39), so only the
                     estimate is editable here. -->
                <div>
                  <label :for="`${uid}-cost`" :class="labelClass">
                    Estimated cost ({{ currencyCodeResolved }})
                  </label>
                  <div class="relative">
                    <span
                      class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-sand-700"
                    >
                      {{ symbolText }}
                    </span>
                    <input
                      :id="`${uid}-cost`"
                      v-model="form.cost"
                      type="text"
                      inputmode="decimal"
                      :class="fieldClass"
                      :style="{ paddingLeft: `calc(${symbolText.length}ch + 1.25rem)` }"
                      :aria-invalid="problem?.field === 'cost'"
                      :aria-describedby="problem?.field === 'cost' ? `${uid}-problem` : undefined"
                    />
                  </div>
                  <p
                    v-if="problem?.field === 'cost'"
                    :id="`${uid}-problem`"
                    class="mt-1 text-sm text-red-700"
                  >
                    {{ problem.message }}
                  </p>
                </div>
                <div v-if="openingHours.length">
                  <p :class="labelClass">Opening hours</p>
                  <ul class="mt-1 space-y-0.5 text-sm text-sand-600">
                    <li v-for="hour in openingHours" :key="hour">{{ hour }}</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <UnsavedBar v-if="asking" @keep="keep" @discard="discard" />
          <div
            v-else
            class="flex justify-end gap-3 border-t border-sand-100 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6"
          >
            <button
              type="button"
              class="inline-flex min-h-11 items-center rounded-lg border border-sand-300 px-4 text-sm font-medium text-sand-700 hover:bg-sand-50 focus-ring"
              @click="emit('close')"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="saving"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-4 text-sm font-medium text-white hover:bg-cta-hover disabled:opacity-50 focus-ring"
            >
              <Icon v-if="saving" name="lucide:loader" class="h-4 w-4 animate-spin" />
              {{ saving ? "Saving…" : "Save" }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
