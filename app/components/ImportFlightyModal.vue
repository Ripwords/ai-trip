<script setup lang="ts">
import { formatCalendarDate } from "../utils/calendar-date"
import { importSummary } from "../utils/flight-facts"

function failure(e: unknown, fallback: string): string {
  return humanMessage((e as { data?: { message?: string } }).data?.message, fallback)
}

interface PreviewRow {
  line: number
  flightDate: string
  flightNumber: string
  departureAirport: string
  arrivalAirport: string
}

interface PreviewResponse {
  totalRows: number
  importableCount: number
  duplicateCount: number
  invalidCount: number
  preview: PreviewRow[]
  issues: { line: number; reason: string }[]
}

interface CommitResponse {
  imported: number
  skipped: number
  failed: number
  issues: { line: number; reason: string }[]
}

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  (e: "close"): void
  (e: "imported"): void
}>()

type Phase = "picker" | "previewing" | "result"
const phase = ref<Phase>("picker")
const error = ref<string | null>(null)
const busy = ref(false)
const fileRef = ref<File | null>(null)
const preview = ref<PreviewResponse | null>(null)
const result = ref<CommitResponse | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

function reset() {
  phase.value = "picker"
  error.value = null
  busy.value = false
  fileRef.value = null
  preview.value = null
  result.value = null
  if (fileInput.value) fileInput.value.value = ""
}

watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
)

async function onPick(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0] ?? null
  if (!file) return
  fileRef.value = file
  busy.value = true
  error.value = null
  try {
    const text = await file.text()
    preview.value = await $fetch<PreviewResponse>("/api/flights/import/preview", {
      method: "POST",
      body: text,
      headers: { "Content-Type": "text/csv" },
    })
    phase.value = "previewing"
  } catch (e: unknown) {
    error.value = failure(e, "Couldn't read that file. Check it's the CSV exported from Flighty.")
  } finally {
    busy.value = false
    // The same file can be chosen again after a failure.
    target.value = ""
  }
}

async function confirmImport() {
  if (!fileRef.value) return
  busy.value = true
  error.value = null
  try {
    const text = await fileRef.value.text()
    result.value = await $fetch<CommitResponse>("/api/flights/import", {
      method: "POST",
      body: text,
      headers: { "Content-Type": "text/csv" },
    })
    phase.value = "result"
    if (result.value.imported > 0) {
      emit("imported")
      if (!props.open) toast.success(resultText.value)
    }
  } catch (e: unknown) {
    error.value = failure(e, "Couldn't import your flights. Please try again.")
  } finally {
    busy.value = false
  }
}

const toast = useToast()

const resultText = computed(() => {
  if (!result.value) return ""
  const { imported, skipped, failed } = result.value
  const parts = [`${imported} ${imported === 1 ? "flight" : "flights"} imported.`]
  if (skipped > 0) parts.push(`${skipped} skipped because you already have them.`)
  if (failed > 0) parts.push(`${failed} couldn't be imported.`)
  return parts.join(" ")
})

function close() {
  emit("close")
}

const panelRef = ref<HTMLElement | null>(null)

useModalA11y(panelRef, {
  isOpen: () => props.open,
  onClose: close,
})

// Freeze the page behind the modal: without this the list underneath scrolls
// under the finger and iOS rubber-bands the whole document.
useBodyScrollLock(() => props.open)
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[70] flex items-end justify-center pb-[var(--keyboard-inset,0px)] sm:items-center"
      >
        <div class="fixed inset-0 bg-black/40" @click="close" />
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-flighty-title"
          tabindex="-1"
          class="sheet relative z-10 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:mx-4 sm:rounded-2xl bg-white p-6 [--sheet-pad:1.5rem] shadow-2xl"
        >
          <div class="flex items-center justify-between">
            <h2 id="import-flighty-title" class="font-display text-lg text-sand-900">
              Import from Flighty
            </h2>
            <AppButton look="quiet" icon="lucide:x" label="Close" class="-mr-2" @click="close" />
          </div>

          <div v-if="phase === 'picker'" class="mt-4 space-y-3">
            <p class="text-sm text-sand-600">
              Upload your Flighty CSV export. You'll see what's in it before anything is added.
            </p>
            <label
              class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-sand-300 p-6 text-center transition hover:bg-sand-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-terra-500"
              :class="busy && 'pointer-events-none opacity-60'"
            >
              <Icon
                v-if="busy"
                name="lucide:loader-2"
                class="h-6 w-6 animate-spin text-terra-500"
              />
              <Icon v-else name="lucide:upload" class="h-6 w-6 text-sand-400" />
              <span class="text-sm text-sand-600">
                <template v-if="busy">Reading your flights…</template>
                <template v-else>Choose a CSV file</template>
              </span>
              <input
                ref="fileInput"
                type="file"
                accept=".csv,text/csv"
                class="sr-only"
                :disabled="busy"
                @change="onPick"
              />
            </label>
            <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
          </div>

          <div v-else-if="phase === 'previewing' && preview" class="mt-4 space-y-4">
            <p aria-live="polite" class="text-sm text-sand-700">
              {{
                importSummary({
                  fresh: preview.importableCount,
                  known: preview.duplicateCount,
                  unreadable: preview.invalidCount,
                })
              }}
            </p>

            <div
              v-if="preview.preview.length > 0"
              class="max-h-60 overflow-y-auto rounded-xl border border-sand-200 scrollbar-thin"
            >
              <table class="w-full text-left text-sm">
                <thead class="bg-sand-100 text-sand-600">
                  <tr>
                    <th class="px-3 py-2 font-medium">Date</th>
                    <th class="px-3 py-2 font-medium">Flight</th>
                    <th class="px-3 py-2 font-medium">Route</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in preview.preview"
                    :key="row.line"
                    class="border-t border-sand-100"
                  >
                    <td class="px-3 py-2 text-sand-700">
                      {{ formatCalendarDate(row.flightDate) }}
                    </td>
                    <td class="px-3 py-2 text-sand-900">{{ row.flightNumber }}</td>
                    <td class="px-3 py-2 text-sand-600">
                      {{ row.departureAirport }} → {{ row.arrivalAirport }}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div
                v-if="preview.importableCount > preview.preview.length"
                class="px-3 py-2 text-sm text-sand-600"
              >
                + {{ preview.importableCount - preview.preview.length }} more
              </div>
            </div>

            <details
              v-if="preview.issues.length > 0"
              class="group rounded-xl border border-sand-200 p-3 text-sm"
            >
              <summary
                class="-m-3 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-3 text-sand-700 focus-ring [&::-webkit-details-marker]:hidden"
              >
                Why some rows will be skipped
                <Icon
                  name="lucide:chevron-down"
                  class="h-4 w-4 shrink-0 text-sand-500 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <ul class="mt-2 space-y-1 text-sand-600">
                <li v-for="issue in preview.issues" :key="issue.line">
                  Line {{ issue.line }}: {{ issue.reason }}
                </li>
              </ul>
            </details>

            <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>

            <div class="flex flex-wrap justify-end gap-2">
              <AppButton look="quiet" :disabled="busy" @click="reset"
                >Choose another file</AppButton
              >
              <AppButton
                v-if="preview.importableCount > 0"
                look="primary"
                :loading="busy"
                loading-text="Importing…"
                @click="confirmImport"
              >
                Import {{ preview.importableCount }}
                {{ preview.importableCount === 1 ? "flight" : "flights" }}
              </AppButton>
              <AppButton v-else look="primary" @click="close">Close</AppButton>
            </div>
          </div>

          <div v-else-if="phase === 'result' && result" class="mt-4 space-y-4">
            <p aria-live="polite" class="text-sm text-sand-700">{{ resultText }}</p>
            <details
              v-if="result.issues.length > 0"
              class="group rounded-xl border border-sand-200 p-3 text-sm"
            >
              <summary
                class="-m-3 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-3 text-sand-700 focus-ring [&::-webkit-details-marker]:hidden"
              >
                Why some flights were left out
                <Icon
                  name="lucide:chevron-down"
                  class="h-4 w-4 shrink-0 text-sand-500 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <ul class="mt-2 space-y-1 text-sand-600">
                <li v-for="issue in result.issues" :key="`${issue.line}-${issue.reason}`">
                  Line {{ issue.line }}: {{ issue.reason }}
                </li>
              </ul>
            </details>
            <div class="flex justify-end">
              <AppButton look="primary" @click="close">Done</AppButton>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
