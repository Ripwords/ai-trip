<script setup lang="ts">
import type { CountryInfo } from "#shared/utils/countries"
import { countryByAlpha2 } from "#shared/utils/countries"
import { VISA_LOOK, type VisaAnswer } from "../utils/visa-answer"

const props = defineProps<{
  passport: string
  destination: CountryInfo
  answer: VisaAnswer
}>()

const emit = defineEmits<{ close: [] }>()

const dialogRef = ref<HTMLElement | null>(null)
const headingId = useId()
useModalA11y(dialogRef, { isOpen: true, onClose: () => emit("close") })
useBodyScrollLock(() => true)

const passportName = computed(() => countryByAlpha2.get(props.passport)?.name ?? props.passport)

const {
  data: details,
  error,
  status,
  refresh,
} = useLazyFetch("/api/visa/details", {
  query: { passport: props.passport, destination: props.destination.alpha2 },
})
const loading = computed(() => status.value === "pending" || status.value === "idle")
</script>

<template>
  <Transition name="sheet" appear>
    <div
      class="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      @click.self="emit('close')"
    >
      <div
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="headingId"
        tabindex="-1"
        class="sheet relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-sand-200 bg-white shadow-2xl focus:outline-none"
      >
        <div class="flex items-start justify-between gap-3 border-b border-sand-200 py-3 pl-6 pr-3">
          <div class="min-w-0 pt-1.5">
            <h2 :id="headingId" class="font-display text-lg text-sand-900">
              Visa details for {{ destination.name }}
            </h2>
            <p class="text-sm text-sand-600">Travelling on a {{ passportName }} passport</p>
          </div>
          <AppButton look="quiet" icon="lucide:x" label="Close" @click="emit('close')" />
        </div>

        <div class="min-h-0 space-y-4 overflow-y-auto p-6">
          <p
            class="flex items-start gap-2.5 rounded-xl border p-3 text-sm font-medium"
            :class="VISA_LOOK[answer.tone].box"
          >
            <Icon :name="VISA_LOOK[answer.tone].icon" class="mt-0.5 h-4 w-4 shrink-0" />
            <span class="min-w-0">{{ answer.text }}</span>
          </p>

          <div v-if="loading" role="status" class="space-y-2.5">
            <p class="text-sm text-sand-600">Looking up the details…</p>
            <div class="h-3.5 w-full animate-pulse rounded bg-sand-100" />
            <div class="h-3.5 w-5/6 animate-pulse rounded bg-sand-100" />
            <div class="h-3.5 w-4/6 animate-pulse rounded bg-sand-100" />
          </div>

          <div v-else-if="error || !details" role="alert" class="space-y-3">
            <p class="text-sm text-sand-700">Couldn't get the details.</p>
            <AppButton @click="refresh()">Try again</AppButton>
          </div>

          <template v-else>
            <p class="text-sm leading-relaxed text-sand-800">{{ details.requirements }}</p>
            <dl v-if="details.cost || details.processingTime" class="space-y-2 text-sm">
              <div v-if="details.cost">
                <dt class="text-sand-600">Cost</dt>
                <dd class="font-medium text-sand-900">{{ details.cost }}</dd>
              </div>
              <div v-if="details.processingTime">
                <dt class="text-sand-600">Processing time</dt>
                <dd class="font-medium text-sand-900">{{ details.processingTime }}</dd>
              </div>
            </dl>
            <p v-if="details.notes" class="text-sm leading-relaxed text-sand-700">
              {{ details.notes }}
            </p>
            <p class="border-t border-sand-200 pt-4 text-sm text-sand-600">
              Written by AI from a web search. Check with the embassy before you travel.
            </p>
          </template>
        </div>
      </div>
    </div>
  </Transition>
</template>
