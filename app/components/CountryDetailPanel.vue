<script setup lang="ts">
import { countryFlag } from "#shared/utils/countries"
import type { CountryInfo } from "#shared/utils/countries"
import type { CountryVisit } from "../utils/country-list"
import { VISA_LOOK, type VisaAnswer } from "../utils/visa-answer"

const props = defineProps<{
  country: CountryInfo | null
  visitType: CountryVisit | undefined
  saving: boolean
  visa: VisaAnswer | "loading" | "failed"
}>()

const emit = defineEmits<{
  close: []
  setVisitType: [country: CountryInfo, type: CountryVisit | null]
  checkVisa: [country: CountryInfo]
  retryVisa: []
}>()

const MARKS = [
  { type: "visited", label: "Visited", icon: "lucide:map-pin-check" },
  { type: "want_to_visit", label: "Want to go", icon: "lucide:heart" },
  { type: "layover", label: "Layover", icon: "lucide:plane" },
] as const satisfies readonly { type: CountryVisit; label: string; icon: string }[]

const panelRef = ref<HTMLElement | null>(null)
const headingId = useId()

useBackLayer(
  () => props.country !== null,
  () => emit("close"),
)
useSheetSwipe(panelRef, () => emit("close"))

// The map stays usable beside the panel, so focus goes in and comes back but is
// not trapped the way a modal would.
let openedFrom: Element | null = null
watch(
  () => props.country,
  async (country, before) => {
    if (country && !before) {
      openedFrom = document.activeElement
      await nextTick()
      panelRef.value?.focus({ preventScroll: true })
    } else if (!country && before) {
      const inside = panelRef.value?.contains(document.activeElement)
      if (inside && openedFrom instanceof HTMLElement) openedFrom.focus({ preventScroll: true })
      openedFrom = null
    }
  },
  { immediate: import.meta.client },
)

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.country) emit("close")
}

function onPointerUp(e: PointerEvent) {
  if (!props.country || !panelRef.value || !(e.target instanceof Element)) return
  if (panelRef.value.contains(e.target)) return
  // Another country switches the panel, and a dialog opened from it sits on top.
  if (e.target.closest("[data-cid], [aria-modal='true']")) return
  emit("close")
}

onMounted(() => {
  document.addEventListener("keydown", onKeydown)
  document.addEventListener("pointerup", onPointerUp)
})
onUnmounted(() => {
  document.removeEventListener("keydown", onKeydown)
  document.removeEventListener("pointerup", onPointerUp)
})

function toggle(type: CountryVisit) {
  if (!props.country || props.saving) return
  emit("setVisitType", props.country, props.visitType === type ? null : type)
}
</script>

<template>
  <!-- A sheet above the tab bar on small screens, the list's own column on large ones. -->
  <Transition
    enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
    enter-from-class="translate-y-full opacity-0 lg:translate-x-6 lg:translate-y-0"
    leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
    leave-to-class="translate-y-full opacity-0 lg:translate-x-6 lg:translate-y-0"
  >
    <div
      v-if="country"
      ref="panelRef"
      role="dialog"
      tabindex="-1"
      :aria-labelledby="headingId"
      class="sheet-lg fixed inset-x-0 bottom-0 z-[70] mx-auto flex max-h-[70dvh] w-full max-w-xl flex-col rounded-t-2xl border border-b-0 border-sand-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl focus:outline-none lg:absolute lg:inset-y-0 lg:left-auto lg:right-0 lg:z-10 lg:mx-0 lg:max-h-none lg:w-96 lg:rounded-2xl lg:border-b lg:pb-0 lg:shadow-lg"
    >
      <div class="flex items-start justify-between gap-3 py-3 pl-5 pr-3">
        <div class="min-w-0 pt-1.5">
          <h2 :id="headingId" class="font-display text-lg text-sand-900">
            {{ countryFlag(country.alpha2) }} {{ country.name }}
          </h2>
          <p class="text-sm text-sand-600">{{ country.region }}</p>
        </div>
        <AppButton look="quiet" icon="lucide:x" label="Close" @click="emit('close')" />
      </div>

      <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <div>
          <div role="group" :aria-label="`Mark ${country.name}`" class="grid grid-cols-3 gap-2">
            <button
              v-for="mark in MARKS"
              :key="mark.type"
              type="button"
              :aria-pressed="visitType === mark.type"
              :aria-disabled="saving"
              class="focus-ring flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-2.5 text-sm font-medium transition"
              :class="
                visitType === mark.type
                  ? 'border-terra-300 bg-terra-50 text-terra-700'
                  : 'border-sand-200 text-sand-700 hover:border-sand-300 hover:bg-sand-50'
              "
              @click="toggle(mark.type)"
            >
              <Icon
                :name="visitType === mark.type ? 'lucide:check' : mark.icon"
                class="h-5 w-5 shrink-0"
              />
              {{ mark.label }}
            </button>
          </div>
          <p v-if="visitType" class="mt-2 text-sm text-sand-600">Choose it again to clear it.</p>
        </div>

        <section aria-label="Visa">
          <p v-if="visa === 'loading'" role="status" class="text-sm text-sand-600">
            Checking the visa rules…
          </p>
          <div v-else-if="visa === 'failed'" role="alert" class="space-y-3">
            <p class="text-sm text-sand-700">Couldn't load the visa rules.</p>
            <AppButton @click="emit('retryVisa')">Try again</AppButton>
          </div>
          <div v-else class="space-y-3">
            <p
              class="flex items-start gap-2.5 rounded-xl border p-3 text-sm font-medium"
              :class="VISA_LOOK[visa.tone].box"
            >
              <Icon :name="VISA_LOOK[visa.tone].icon" class="mt-0.5 h-4 w-4 shrink-0" />
              <span class="min-w-0">{{ visa.text }}</span>
            </p>
            <AppButton v-if="visa.action === 'details'" block @click="emit('checkVisa', country)">
              Get visa details
            </AppButton>
            <AppButton v-else-if="visa.action === 'add-passport'" block to="/settings">
              Add a passport
            </AppButton>
          </div>
        </section>
      </div>
    </div>
  </Transition>
</template>
