<script setup lang="ts">
import { countryFlag } from "#shared/utils/countries"
import type { CountryInfo } from "#shared/utils/countries"
import type { VisitType } from "./ScratchMap.vue"

const props = defineProps<{
  country: CountryInfo | null
  visitType: VisitType | undefined
  loading: boolean
  visaStatus?: { visaStatus: string; maxStayDays: number | null }
}>()

const emit = defineEmits<{
  close: []
  setVisitType: [country: CountryInfo, type: VisitType | null]
  checkVisa: [country: CountryInfo]
}>()

const panelRef = ref<HTMLElement | null>(null)
const mobileSheetRef = ref<HTMLElement | null>(null)
const desktopHeadingId = useId()
const mobileHeadingId = useId()

function handleKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.country) emit("close")
}

function handleClickOutside(e: MouseEvent) {
  if (!props.country) return
  const target = e.target as Element
  // A country on the map: its own click switches the panel, so don't close first.
  if (target.closest?.("[data-cid]")) return
  // Guard: if neither panel has mounted yet (DOM not flushed after v-if toggle), bail
  if (!panelRef.value && !mobileSheetRef.value) return
  if (panelRef.value?.contains(target) || mobileSheetRef.value?.contains(target)) return
  emit("close")
}

onMounted(() => {
  document.addEventListener("keydown", handleKeydown)
  document.addEventListener("pointerup", handleClickOutside)
})
onUnmounted(() => {
  document.removeEventListener("keydown", handleKeydown)
  document.removeEventListener("pointerup", handleClickOutside)
})

function handleSetType(type: VisitType) {
  if (!props.country) return
  // If already this type, clear it (toggle off)
  if (props.visitType === type) {
    emit("setVisitType", props.country, null)
  } else {
    emit("setVisitType", props.country, type)
  }
}
</script>

<template>
  <!-- Desktop: right sidebar -->
  <Transition
    enter-active-class="duration-200 ease-out"
    enter-from-class="translate-x-full"
    enter-to-class="translate-x-0"
    leave-active-class="duration-150 ease-in"
    leave-from-class="translate-x-0"
    leave-to-class="translate-x-full"
  >
    <div
      v-if="country"
      ref="panelRef"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="desktopHeadingId"
      class="absolute inset-y-0 right-0 z-10 hidden w-full max-w-sm flex-col border-l border-sand-200 bg-white shadow-xl [@media(min-width:640px)_and_(min-height:560px)]:flex"
    >
      <!-- Header -->
      <div class="flex items-center justify-between border-b border-sand-200 px-5 py-4">
        <div>
          <h2 :id="desktopHeadingId" class="font-display text-lg text-sand-900">
            {{ countryFlag(country.alpha2) }} {{ country.name }}
          </h2>
          <p class="text-sm text-sand-500">{{ country.region }}</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="focus-ring inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-400 transition hover:bg-sand-100 hover:text-sand-700"
          @click="emit('close')"
        >
          <Icon name="lucide:x" class="h-5 w-5" />
        </button>
      </div>

      <!-- Body -->
      <div class="flex-1 space-y-3 overflow-y-auto p-5">
        <p class="text-xs font-medium uppercase tracking-wider text-sand-600">Mark as</p>

        <!-- Visited button -->
        <button
          class="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition"
          :class="
            visitType === 'visited'
              ? 'border-terra-300 bg-terra-50 text-terra-700'
              : 'border-sand-200 text-sand-700 hover:border-sand-300 hover:bg-sand-50'
          "
          :disabled="loading"
          @click="handleSetType('visited')"
        >
          <Icon
            :name="visitType === 'visited' ? 'lucide:check-circle-2' : 'lucide:circle'"
            class="h-5 w-5 shrink-0"
          />
          <div>
            <p class="font-medium">Visited</p>
            <p class="text-xs opacity-70">
              {{ visitType === "visited" ? "Click to remove" : "Been here and explored" }}
            </p>
          </div>
        </button>

        <!-- Layover button -->
        <button
          class="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition"
          :class="
            visitType === 'layover'
              ? 'border-ocean-300 bg-ocean-50 text-ocean-700'
              : 'border-sand-200 text-sand-700 hover:border-sand-300 hover:bg-sand-50'
          "
          :disabled="loading"
          @click="handleSetType('layover')"
        >
          <Icon
            :name="visitType === 'layover' ? 'lucide:check-circle-2' : 'lucide:circle'"
            class="h-5 w-5 shrink-0"
          />
          <div>
            <p class="font-medium">Layover</p>
            <p class="text-xs opacity-70">
              {{ visitType === "layover" ? "Click to remove" : "Transit or brief stop" }}
            </p>
          </div>
        </button>

        <!-- Want to visit button -->
        <button
          class="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition"
          :class="
            visitType === 'want_to_visit'
              ? 'border-forest-300 bg-forest-50 text-forest-700'
              : 'border-sand-200 text-sand-700 hover:border-sand-300 hover:bg-sand-50'
          "
          :disabled="loading"
          @click="handleSetType('want_to_visit')"
        >
          <Icon
            :name="visitType === 'want_to_visit' ? 'lucide:check-circle-2' : 'lucide:circle'"
            class="h-5 w-5 shrink-0"
          />
          <div>
            <p class="font-medium">Want to visit</p>
            <p class="text-xs opacity-70">
              {{ visitType === "want_to_visit" ? "Click to remove" : "On your bucket list" }}
            </p>
          </div>
        </button>

        <div class="my-2 border-t border-sand-100" />

        <!-- Visa section -->
        <div class="space-y-2.5">
          <VisaBadge
            :destination-country="country.alpha2"
            :visa-status="visaStatus?.visaStatus"
            :max-stay-days="visaStatus?.maxStayDays"
          />
          <button
            class="flex w-full items-center gap-3 rounded-xl border border-sand-200 px-4 py-3 text-left text-sand-700 transition hover:border-sand-300 hover:bg-sand-50"
            @click="emit('checkVisa', country)"
          >
            <Icon name="lucide:file-text" class="h-5 w-5 shrink-0 text-ocean-500" />
            <div>
              <p class="font-medium">Get visa details</p>
              <p class="text-xs opacity-70">AI-powered summary of requirements</p>
            </div>
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- Mobile: bottom sheet -->
  <Transition
    enter-active-class="duration-200 ease-out"
    enter-from-class="translate-y-full"
    enter-to-class="translate-y-0"
    leave-active-class="duration-150 ease-in"
    leave-from-class="translate-y-0"
    leave-to-class="translate-y-full"
  >
    <div
      v-if="country"
      ref="mobileSheetRef"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="mobileHeadingId"
      class="fixed inset-x-0 bottom-0 z-[70] flex flex-col rounded-t-2xl border-t border-sand-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl [@media(min-width:640px)_and_(min-height:560px)]:hidden"
      style="max-height: 60dvh"
    >
      <!-- Header -->
      <div class="flex items-center justify-between px-5 pb-3 pt-4">
        <div>
          <h2 :id="mobileHeadingId" class="font-display text-lg text-sand-900">
            {{ countryFlag(country.alpha2) }} {{ country.name }}
          </h2>
          <p class="text-sm text-sand-500">{{ country.region }}</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="focus-ring inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sand-400 transition hover:bg-sand-100 hover:text-sand-700"
          @click="emit('close')"
        >
          <Icon name="lucide:x" class="h-5 w-5" />
        </button>
      </div>

      <!-- Body -->
      <div class="flex-1 space-y-2.5 overflow-y-auto px-5 pb-5">
        <p class="text-xs font-medium uppercase tracking-wider text-sand-600">Mark as</p>

        <div class="grid grid-cols-3 gap-2">
          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'visited'
                ? 'border-terra-300 bg-terra-50 text-terra-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('visited')"
          >
            <Icon
              :name="visitType === 'visited' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Visited</span>
          </button>

          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'layover'
                ? 'border-ocean-300 bg-ocean-50 text-ocean-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('layover')"
          >
            <Icon
              :name="visitType === 'layover' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Layover</span>
          </button>

          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'want_to_visit'
                ? 'border-forest-300 bg-forest-50 text-forest-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('want_to_visit')"
          >
            <Icon
              :name="visitType === 'want_to_visit' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Want to visit</span>
          </button>
        </div>

        <!-- Visa section -->
        <VisaBadge
          :destination-country="country.alpha2"
          :visa-status="visaStatus?.visaStatus"
          :max-stay-days="visaStatus?.maxStayDays"
        />
        <button
          class="flex w-full items-center justify-center gap-2 rounded-xl border border-sand-200 px-4 py-3 text-sm font-medium text-sand-700 transition hover:bg-sand-50"
          @click="emit('checkVisa', country)"
        >
          <Icon name="lucide:file-text" class="h-4 w-4 text-ocean-500" />
          Get visa details
        </button>
      </div>
    </div>
  </Transition>

  <!-- Mobile backdrop -->
  <Transition
    enter-active-class="duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="country"
      class="fixed inset-0 z-[60] bg-black/20 [@media(min-width:640px)_and_(min-height:560px)]:hidden"
      @click="emit('close')"
    />
  </Transition>
</template>
