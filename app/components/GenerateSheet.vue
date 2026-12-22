<script setup lang="ts">
import type { OutlineRow } from "~/composables/useGenerateFullItinerary"
import type { OutlineOffer } from "~/utils/generation-plan"

const props = defineProps<{
  open: boolean
  phase: "idle" | "outline" | "drafting" | "done"
  loading: boolean
  offer: OutlineOffer
  creditsLeft: number | undefined
  /** Empty days whose draft hasn't been answered yet. */
  draftsWaiting: boolean
  errorMessage: string
  noticeMessage: string
}>()
const rows = defineModel<OutlineRow[]>("rows", { required: true })
const emit = defineEmits<{ close: []; start: []; draft: [] }>()

const THEME_MAX = 120

const sheetRef = ref<HTMLElement | null>(null)
const headingId = useId()
const costId = useId()

const ticked = computed(() => rows.value.filter((row) => row.ticked).length)
const cost = computed(() => draftCost(ticked.value, props.creditsLeft))
const outlineReady = computed(() => props.phase === "outline")

function patchRow(dayId: string, patch: Partial<Pick<OutlineRow, "theme" | "ticked">>) {
  rows.value = rows.value.map((row) => (row.dayId === dayId ? { ...row, ...patch } : row))
}

useModalA11y(sheetRef, { isOpen: () => props.open, onClose: () => emit("close") })
useBodyScrollLock(() => props.open)
</script>

<template>
  <Transition
    enter-active-class="duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="open"
      class="fixed inset-0 z-[70] bg-sand-900/30 backdrop-blur-[2px]"
      @click="emit('close')"
    />
  </Transition>

  <Transition
    enter-active-class="duration-200 ease-out"
    enter-from-class="translate-y-full lg:translate-y-0 lg:translate-x-full"
    enter-to-class="translate-y-0 lg:translate-x-0"
    leave-active-class="duration-150 ease-in"
    leave-from-class="translate-y-0 lg:translate-x-0"
    leave-to-class="translate-y-full lg:translate-y-0 lg:translate-x-full"
  >
    <div
      v-if="open"
      ref="sheetRef"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="headingId"
      tabindex="-1"
      class="fixed inset-x-0 bottom-0 z-[70] flex max-h-[85dvh] flex-col rounded-t-2xl border border-sand-200 bg-white shadow-2xl focus:outline-none lg:inset-x-auto lg:bottom-auto lg:right-0 lg:top-0 lg:h-full lg:max-h-none lg:w-md lg:rounded-none lg:rounded-l-2xl"
    >
      <div class="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 :id="headingId" class="min-w-0 font-display text-lg text-sand-900">
          {{ outlineReady ? "Check the outline" : "Draft the empty days" }}
        </h2>
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-600 transition hover:bg-sand-100 focus-ring"
          aria-label="Close"
          @click="emit('close')"
        >
          <Icon name="lucide:x" class="h-4 w-4" />
        </button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
        <p v-if="loading" role="status" class="flex items-center gap-2 py-4 text-sm text-sand-700">
          <Icon name="lucide:loader-2" class="h-4 w-4 shrink-0 animate-spin" />
          {{ creditsLeft === undefined ? "Checking your trip…" : "Getting the outline ready…" }}
        </p>

        <template v-else-if="outlineReady">
          <p class="text-sm text-sand-700">
            Change any theme, and untick the days you'd rather plan yourself.
          </p>
          <p
            v-if="noticeMessage"
            role="status"
            class="mt-3 rounded-xl bg-sand-100 p-3 text-sm text-sand-800"
          >
            {{ noticeMessage }}
          </p>
          <ul class="mt-3 divide-y divide-sand-200">
            <li v-for="row in rows" :key="row.dayId" class="flex items-start gap-2 py-3">
              <label class="mt-6 flex h-11 w-9 shrink-0 cursor-pointer items-center">
                <input
                  type="checkbox"
                  class="h-5 w-5 accent-(--color-cta) focus-ring"
                  :checked="row.ticked"
                  :aria-label="`Draft Day ${row.dayNumber}`"
                  @change="patchRow(row.dayId, { ticked: !row.ticked })"
                />
              </label>
              <div class="min-w-0 flex-1">
                <span class="text-sm font-medium text-sand-800">Day {{ row.dayNumber }}</span>
                <textarea
                  rows="2"
                  class="mt-1 block min-h-11 w-full resize-none field-sizing-content rounded-xl border border-sand-300 bg-white px-3 py-2.5 text-base text-sand-900 placeholder:text-sand-500 focus-ring disabled:opacity-50 sm:text-sm"
                  :value="row.theme"
                  :disabled="!row.ticked"
                  :maxlength="THEME_MAX"
                  :aria-label="`Theme for Day ${row.dayNumber}`"
                  placeholder="A good mix"
                  @keydown.enter.prevent
                  @input="
                    patchRow(row.dayId, { theme: ($event.target as HTMLTextAreaElement).value })
                  "
                />
              </div>
            </li>
          </ul>
        </template>

        <template v-else>
          <p v-if="offer === 'nothing'" class="text-sm text-sand-700">
            {{
              draftsWaiting
                ? "Every empty day already has a draft waiting for you. Keep or discard those first."
                : "Every day already has something planned. To add more to one, open it and use Fill the gaps."
            }}
          </p>
          <p v-else-if="offer === 'no-credits'" class="text-sm text-sand-700">
            You're out of AI credits until next month.
          </p>
          <template v-else>
            <p class="text-sm text-sand-700">
              First you get an outline: one theme for each empty day. You choose the days and change
              the themes before anything is drafted.
            </p>
            <p class="mt-3 text-sm text-sand-700">
              The outline uses 1 AI credit. Each day you draft uses 1 more.
              <template v-if="creditsLeft !== undefined">You have {{ creditsLeft }} left.</template>
            </p>
          </template>
        </template>

        <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-red-700">
          {{ errorMessage }}
        </p>
      </div>

      <div
        v-if="!loading"
        class="border-t border-sand-200 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      >
        <p v-if="outlineReady" :id="costId" aria-live="polite" class="mb-2 text-sm text-sand-700">
          {{ cost.text }}
        </p>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            class="min-h-11 rounded-full px-4 text-sm text-sand-700 transition hover:bg-sand-100 focus-ring"
            @click="emit('close')"
          >
            {{ offer === "nothing" || offer === "no-credits" ? "Close" : "Cancel" }}
          </button>
          <button
            v-if="outlineReady"
            type="button"
            :disabled="!cost.affordable"
            :aria-describedby="costId"
            class="min-h-11 rounded-full bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover disabled:opacity-50 focus-ring"
            @click="emit('draft')"
          >
            {{ ticked === 0 ? "Draft days" : `Draft ${ticked} ${ticked === 1 ? "day" : "days"}` }}
          </button>
          <button
            v-else-if="offer !== 'nothing' && offer !== 'no-credits'"
            type="button"
            class="min-h-11 rounded-full bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
            @click="emit('start')"
          >
            {{ offer === "buy" ? "Write the outline · 1 credit" : "Try again" }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>
