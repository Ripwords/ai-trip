<script setup lang="ts">
import {
  bookingOriginHint,
  bookingZone,
  buildBookingBody,
  editableBookingFields,
  isDerivedBooking,
  missingFieldsSummary,
  needsDetails,
  toLocalInput,
  type BookingField,
  type BookingRow as Reservation,
} from "~/utils/booking-rows"

const props = defineProps<{
  tripId: string
  currencyCode: string
  /** Viewers see the bookings but cannot change them; writes are editor-only. */
  readonly?: boolean
}>()

const toast = useToast()

const emit = defineEmits<{
  "edit-in-itinerary": [dayId: string | null]
  /** A booking's amount or status changed, so the server-computed total has. */
  changed: []
}>()

const {
  data: reservations,
  error,
  refresh,
} = await useFetch<Reservation[]>(`/api/trips/${props.tripId}/reservations`, {
  key: `reservations-${props.tripId}`,
})
useKeepLastLoaded(reservations, error, () =>
  toast.error("Couldn't refresh the bookings. Showing what was here before."),
)

const showAddForm = ref(false)
const saving = ref(false)
const formHeading = ref<HTMLElement | null>(null)
/** What opened the form, so closing it does not drop the keyboard at the page top. */
let opener: string | null = null
const editingId = ref<string | null>(null)

// Which row is being edited, so the form can drop the fields the itinerary
// owns instead of re-asking for the hotel name and dates it already has.
const editingRow = computed(() => reservations.value?.find((r) => r.id === editingId.value) ?? null)
const formFields = computed<BookingField[]>(() =>
  editingRow.value
    ? editableBookingFields(editingRow.value)
    : editableBookingFields({ source: "manual", stayId: null, detachedAt: null }),
)
const editingDerived = computed(() => !!editingRow.value && isDerivedBooking(editingRow.value))
function shows(field: BookingField): boolean {
  return formFields.value.includes(field)
}

const uid = useId()
const addButtonId = `${uid}-add`

// Form fields
const formType = ref("accommodation")
const formStatus = ref("confirmed")
const formName = ref("")
const formConfirmation = ref("")
const formProvider = ref("")
const formNotes = ref("")
const formStartDate = ref("")
const formEndDate = ref("")
const formAmount = ref("")

const types = [
  "flight",
  "accommodation",
  "restaurant",
  "car_rental",
  "activity",
  "transport",
  "other",
] as const

// Flights are added by number on the Flights tab or page, where they get live
// status. Existing flight bookings still render and stay editable as flights.
const addTypes = ["accommodation", "restaurant", "car_rental", "activity", "transport", "other"]
const typeOptions = computed(() => (editingRow.value?.type === "flight" ? types : addTypes))

const statuses = ["confirmed", "pending", "cancelled"] as const

const typeIcons: Record<string, string> = {
  flight: "lucide:plane",
  accommodation: "lucide:bed-double",
  restaurant: "lucide:utensils",
  car_rental: "lucide:car",
  activity: "lucide:ticket",
  transport: "lucide:bus",
  other: "lucide:package",
}

const statusClasses: Record<string, string> = {
  confirmed: "bg-forest-50 text-forest-700",
  pending: "bg-amber-50 text-amber-700",
  cancelled: "bg-red-50 text-red-700",
}

function resetForm() {
  formType.value = "accommodation"
  formStatus.value = "confirmed"
  formName.value = ""
  formConfirmation.value = ""
  formProvider.value = ""
  formNotes.value = ""
  formStartDate.value = ""
  formEndDate.value = ""
  formAmount.value = ""
  editingId.value = null
}

async function openForm(from: string) {
  opener = from
  showAddForm.value = true
  await nextTick()
  formHeading.value?.focus()
}

async function closeForm() {
  showAddForm.value = false
  resetForm()
  await nextTick()
  document.getElementById(opener ?? addButtonId)?.focus()
}

function startAdd() {
  resetForm()
  openForm(addButtonId)
}

function startEdit(r: Reservation) {
  editingId.value = r.id
  formType.value = r.type
  formStatus.value = r.status
  formName.value = r.name
  formConfirmation.value = r.confirmationNumber ?? ""
  formProvider.value = r.provider ?? ""
  formNotes.value = r.notes ?? ""
  formStartDate.value = toLocalInput(r.startDate)
  formEndDate.value = toLocalInput(r.endDate)
  formAmount.value = r.amount ?? ""
  openForm(`edit-booking-${r.id}`)
}

function reason(e: unknown, fallback: string) {
  return humanMessage((e as { data?: { message?: string } }).data?.message, fallback)
}

async function submitReservation() {
  if (!formName.value.trim() || saving.value) return
  saving.value = true
  try {
    // Only sends what this row's card is allowed to own. A derived row that
    // posted its mirrored name or dates would be rejected with a 409 — those
    // belong to the stay, and the itinerary is where they're changed.
    const body = buildBookingBody(
      {
        type: formType.value,
        status: formStatus.value,
        name: formName.value,
        confirmationNumber: formConfirmation.value,
        provider: formProvider.value,
        notes: formNotes.value,
        startDate: formStartDate.value,
        endDate: formEndDate.value,
        amount: formAmount.value,
      },
      editingRow.value,
    )

    if (editingId.value) {
      await $fetch(`/api/trips/${props.tripId}/reservations/${editingId.value}`, {
        method: "PUT",
        body,
      })
    } else {
      await $fetch(`/api/trips/${props.tripId}/reservations`, {
        method: "POST",
        body,
      })
    }
    toast.success(editingId.value ? "Booking saved." : "Booking added.")
    await refresh()
    await closeForm()
    emit("changed")
  } catch (e: unknown) {
    console.error("Failed to save reservation:", e)
    toast.error(reason(e, "Couldn't save the booking. Please try again."))
  } finally {
    saving.value = false
  }
}

const { confirm } = useConfirm()

async function deleteReservation(r: Reservation) {
  const ok = await confirm({
    title: `Delete ${r.name}?`,
    message: "Its confirmation number, dates and amount go with it. This can't be undone.",
    confirmText: "Delete booking",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/trips/${props.tripId}/reservations/${r.id}`, {
      method: "DELETE",
    })
    if (editingId.value === r.id) await closeForm()
    toast.success("Booking deleted.")
    await refresh()
    await nextTick()
    document.getElementById(addButtonId)?.focus()
    emit("changed")
  } catch (e: unknown) {
    console.error("Failed to delete reservation:", e)
    toast.error(reason(e, "Couldn't delete the booking. Please try again."))
  }
}

const { format: formatCurrencyRaw } = useCurrencyFormat(() => props.currencyCode)

function formatCurrency(amount: string): string {
  return formatCurrencyRaw(amount)
}

const showEndDate = computed(
  () => formType.value === "accommodation" || formType.value === "car_rental",
)

const dateLabels = computed(() => {
  if (formType.value === "accommodation") return { start: "Check-in", end: "Check-out" }
  if (formType.value === "car_rental") return { start: "Pick-up", end: "Drop-off" }
  return { start: "Date and time", end: "" }
})
</script>

<template>
  <div class="space-y-6">
    <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-base font-semibold text-sand-900">Bookings</h3>
        <AppButton
          v-if="!readonly && !showAddForm"
          :id="addButtonId"
          look="primary"
          icon="lucide:plus"
          @click="startAdd"
        >
          Add booking
        </AppButton>
      </div>

      <form
        v-if="showAddForm && !readonly"
        class="mt-4 space-y-4 border-b border-sand-100 pb-5"
        @submit.prevent="submitReservation"
        @keydown.esc="closeForm"
      >
        <h4
          ref="formHeading"
          tabindex="-1"
          class="text-sm font-semibold text-sand-900 focus:outline-none"
        >
          {{ editingRow ? `Edit ${editingRow.name}` : "New booking" }}
        </h4>
        <p v-if="!editingId" class="text-sm text-sand-600">
          Adding a flight? Use its flight number on the
          <NuxtLink to="/flights" class="font-medium text-terra-700 underline focus-ring"
            >Flights page</NuxtLink
          >
          to get times, gates and delays.
        </p>
        <!--
          A derived row's hotel and nights come from the itinerary, so the form
          shows them as read-only context and sends the user back there to
          change them, rather than asking for them a second time.
        -->
        <div v-if="editingDerived && editingRow" class="rounded-xl bg-sand-50 px-3 py-2.5 text-sm">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-medium text-sand-900 truncate">{{ editingRow.name }}</p>
              <p v-if="editingRow.startDate" class="mt-0.5 text-sm text-sand-600">
                <NuxtTime
                  :datetime="editingRow.startDate"
                  locale="en-US"
                  :time-zone="bookingZone(editingRow.startDate)"
                  month="short"
                  day="numeric"
                />
                <template v-if="editingRow.endDate">
                  to
                  <NuxtTime
                    :datetime="editingRow.endDate"
                    locale="en-US"
                    :time-zone="bookingZone(editingRow.endDate)"
                    month="short"
                    day="numeric"
                /></template>
              </p>
            </div>
            <AppButton
              class="shrink-0"
              @click="emit('edit-in-itinerary', editingRow.itineraryDayId)"
            >
              Edit in itinerary
            </AppButton>
          </div>
          <p v-if="editingRow.missingFields.length" class="mt-2 text-sm text-sand-600">
            Just add the {{ missingFieldsSummary(editingRow.missingFields) }}.
          </p>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <div v-if="shows('type')">
            <label :for="`${uid}-type`" class="mb-1 block text-sm font-medium text-sand-700">
              Type
            </label>
            <select
              :id="`${uid}-type`"
              v-model="formType"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            >
              <option v-for="o in typeOptions" :key="o" :value="o">{{ formatType(o) }}</option>
            </select>
          </div>
          <div>
            <label :for="`${uid}-status`" class="mb-1 block text-sm font-medium text-sand-700">
              Status
            </label>
            <select
              :id="`${uid}-status`"
              v-model="formStatus"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            >
              <option v-for="o in statuses" :key="o" :value="o">{{ formatType(o) }}</option>
            </select>
          </div>
          <div v-if="shows('name')" class="sm:col-span-2">
            <label :for="`${uid}-name`" class="mb-1 block text-sm font-medium text-sand-700">
              Name
            </label>
            <input
              :id="`${uid}-name`"
              v-model="formName"
              type="text"
              placeholder="e.g. Tokyo to Osaka Shinkansen"
              required
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div v-if="shows('startDate')">
            <label :for="`${uid}-start`" class="mb-1 block text-sm font-medium text-sand-700">
              {{ dateLabels.start }}
            </label>
            <input
              :id="`${uid}-start`"
              v-model="formStartDate"
              type="datetime-local"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div v-if="shows('endDate') && showEndDate">
            <label :for="`${uid}-end`" class="mb-1 block text-sm font-medium text-sand-700">
              {{ dateLabels.end }}
            </label>
            <input
              :id="`${uid}-end`"
              v-model="formEndDate"
              type="datetime-local"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div>
            <label
              :for="`${uid}-confirmation`"
              class="mb-1 block text-sm font-medium text-sand-700"
            >
              Confirmation number (optional)
            </label>
            <input
              :id="`${uid}-confirmation`"
              v-model="formConfirmation"
              type="text"
              autocomplete="off"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
            <p class="mt-1 text-sm text-sand-600">Viewers of this trip can't see it.</p>
          </div>
          <div>
            <label :for="`${uid}-provider`" class="mb-1 block text-sm font-medium text-sand-700">
              Provider (optional)
            </label>
            <input
              :id="`${uid}-provider`"
              v-model="formProvider"
              type="text"
              placeholder="e.g. Booking.com"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div>
            <label :for="`${uid}-amount`" class="mb-1 block text-sm font-medium text-sand-700">
              Amount (optional)
            </label>
            <input
              :id="`${uid}-amount`"
              v-model="formAmount"
              type="number"
              step="0.01"
              inputmode="decimal"
              placeholder="0.00"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div class="sm:col-span-2">
            <label :for="`${uid}-notes`" class="mb-1 block text-sm font-medium text-sand-700">
              Notes (optional)
            </label>
            <textarea
              :id="`${uid}-notes`"
              v-model="formNotes"
              rows="2"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
        </div>
        <div class="flex gap-2">
          <AppButton type="submit" look="primary" :loading="saving" loading-text="Saving…">
            {{ editingId ? "Save booking" : "Add booking" }}
          </AppButton>
          <AppButton look="quiet" @click="closeForm">Cancel</AppButton>
        </div>
      </form>

      <div v-if="error && !reservations" role="alert" class="mt-3 space-y-3">
        <p class="text-sm text-sand-700">Couldn't load the bookings.</p>
        <AppButton @click="refresh()">Try again</AppButton>
      </div>

      <div v-else-if="reservations?.length" class="mt-4 space-y-2">
        <div
          v-for="r in reservations"
          :key="r.id"
          class="rounded-xl border border-sand-200 px-3 py-2.5"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-start gap-2 min-w-0">
              <Icon
                :name="typeIcons[r.type] || 'lucide:package'"
                class="mt-0.5 h-4 w-4 shrink-0 text-sand-500"
              />
              <div class="min-w-0">
                <p class="break-words text-sm font-medium text-sand-900">{{ r.name }}</p>
                <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-sand-600">
                  <span
                    class="inline-block rounded-full px-2 py-0.5 text-sm font-medium"
                    :class="statusClasses[r.status] || 'bg-sand-100 text-sand-700'"
                  >
                    {{ formatType(r.status) }}
                  </span>
                  <span
                    class="inline-block rounded-full bg-sand-100 px-2 py-0.5 text-sm font-medium text-sand-600"
                  >
                    {{ formatType(r.type) }}
                  </span>
                  <span v-if="r.provider" class="text-sand-700">{{ r.provider }}</span>
                  <span
                    v-if="bookingOriginHint(r)"
                    class="inline-flex items-center gap-1.5 rounded-full bg-ocean-50 px-2 py-0.5 text-sm font-medium text-ocean-700"
                  >
                    <Icon name="lucide:link" class="h-3.5 w-3.5" />
                    {{ bookingOriginHint(r) }}
                  </span>
                  <span
                    v-if="needsDetails(r)"
                    class="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-sm font-medium text-amber-700"
                  >
                    Needs details
                  </span>
                </div>
                <p v-if="needsDetails(r)" class="mt-1 text-sm text-sand-700">
                  Add the {{ missingFieldsSummary(r.missingFields) }}. The rest came from your
                  itinerary.
                </p>
                <div
                  v-if="r.startDate || r.confirmationNumber"
                  class="mt-1 flex flex-wrap items-center gap-2 text-sm text-sand-600"
                >
                  <span v-if="r.startDate" class="flex items-center gap-1.5">
                    <Icon name="lucide:calendar" class="h-3.5 w-3.5" />
                    <NuxtTime
                      :datetime="r.startDate"
                      locale="en-US"
                      :time-zone="bookingZone(r.startDate)"
                      month="short"
                      day="numeric"
                    />
                    <template v-if="r.endDate">
                      to
                      <NuxtTime
                        :datetime="r.endDate"
                        locale="en-US"
                        :time-zone="bookingZone(r.endDate)"
                        month="short"
                        day="numeric"
                    /></template>
                  </span>
                  <span v-if="r.confirmationNumber" class="flex items-center gap-1.5 text-sand-700">
                    <Icon name="lucide:hash" class="h-3.5 w-3.5" />
                    {{ r.confirmationNumber }}
                  </span>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <span v-if="r.amount" class="text-sm font-semibold text-sand-900 tabular-nums">
                {{ formatCurrency(r.amount) }}
              </span>
            </div>
          </div>
          <p v-if="r.notes" class="mt-1.5 break-words sm:ml-6 text-sm text-sand-700">
            {{ r.notes }}
          </p>
          <div v-if="!readonly" class="-mb-1 mt-1 flex justify-end">
            <AppButton
              v-if="isDerivedBooking(r)"
              look="quiet"
              @click="emit('edit-in-itinerary', r.itineraryDayId)"
            >
              Edit in itinerary
            </AppButton>
            <AppButton
              :id="`edit-booking-${r.id}`"
              look="quiet"
              icon="lucide:pencil"
              :label="`Edit ${r.name}`"
              @click="startEdit(r)"
            />
            <AppButton
              v-if="!isDerivedBooking(r)"
              look="quiet-danger"
              icon="lucide:trash-2"
              :label="`Delete ${r.name}`"
              @click="deleteReservation(r)"
            />
          </div>
        </div>
      </div>

      <p v-else class="mt-1 text-sm text-sand-600">
        {{
          readonly
            ? "No bookings yet."
            : "Keep hotels, restaurants, trains and tickets here, with their confirmation numbers."
        }}
      </p>
    </div>
  </div>
</template>
