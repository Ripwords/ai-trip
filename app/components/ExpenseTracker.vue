<script setup lang="ts">
import type { TripExpenseSummary } from "#shared/utils/expense-summary"
import type {
  ExpenseListParams,
  ExpenseSortField,
  ExpenseSortOrder,
} from "#shared/utils/expense-list"
import { SPLIT_MODES, type SplitMode } from "#shared/utils/splits"
import { TRIP_CURRENCIES, currencyDecimals } from "#shared/utils/currency"
import { fromMinorUnits, toMinorUnits } from "#shared/utils/money"

/** Receipt metadata as the list endpoint embeds it (#48). Never the storage key. */
interface ExpenseReceipt {
  id: string
  fileName: string
  mimeType: string
  sizeBytes: number
  url: string
}

interface Expense {
  id: string
  description: string
  /** What was actually paid, in `currencyCode`. Never rewritten (#47). */
  amount: string
  /** NULL on legacy rows whose provenance was never recorded (pre-#47). */
  currencyCode: string | null
  /** The derived trip-currency figure; null only on pre-#47 rows. */
  amountInTripCurrency: string | null
  category: string
  activityId: string | null
  paidById: string | null
  paidAt: string | null
  splitMode: string
  /** Resolved per-participant amounts; null means "equal across everyone". */
  splits: Record<string, string> | null
  attachments: ExpenseReceipt[]
}

interface ExpenseActivity {
  id: string
  name: string
}

interface Member {
  userId: string
  user: { name: string; image: string | null }
  role: string
}

const props = defineProps<{
  tripId: string
  tripName: string
  budget: string | null
  currencyCode: string
  members?: Member[]
  /**
   * Owned by the page so the Overview tab and this tracker read the same list.
   * This component used to run its own useFetch, which meant a second request
   * for the same endpoint and an Overview that went stale after every edit.
   */
  expenses: Expense[]
  /**
   * Server-computed totals, budget, breakdowns and settlement (#38). This
   * component used to add the expense list up itself, and its answer differed
   * from both TripOverview's and TripStats'.
   */
  summary: TripExpenseSummary | null
  /** For linking an expense to a planned activity (#39). */
  activities?: ExpenseActivity[]
  /**
   * Server-side filter/sort state (#49). The rows in `expenses` are the pages
   * fetched under these parameters, so the controls below change the query
   * rather than filtering an array the browser already downloaded.
   */
  filters: ExpenseListParams
  /** Rows matching the filter across every page, and their sum. */
  filteredCount: number
  filteredTotal: number
  /** Whether another page exists. */
  hasMore: boolean
  loadingMore?: boolean
  /** Viewers see the money but cannot change it; every write is editor-only. */
  readonly?: boolean
}>()

const emit = defineEmits<{
  budgetUpdated: []
  expensesChanged: []
  "update:filters": [ExpenseListParams]
  loadMore: []
  exportCsv: []
}>()

const expenses = computed(() => props.expenses)
/** Ask the page to refetch; it owns the data. Fire-and-forget by design. */
const refresh = () => emit("expensesChanged")

const editingBudget = ref(false)
const budgetInput = ref(props.budget ?? "")
const showAddForm = ref(false)
const editingExpenseId = ref<string | null>(null)
const savingBudget = ref(false)
const submittingExpense = ref(false)

const formHeading = ref<HTMLElement | null>(null)
const receiptDialog = ref<HTMLElement | null>(null)
const budgetField = ref<HTMLInputElement | null>(null)

const uid = useId()
const addButtonId = `${uid}-add`
const budgetButtonId = `${uid}-edit-budget`
const descriptionId = `${uid}-description`
const amountId = `${uid}-amount`
const currencyId = `${uid}-currency`
const categoryId = `${uid}-category`
const dateId = `${uid}-date`
const paidById = `${uid}-paid-by`
const activityFieldId = `${uid}-activity`
const splitModeId = `${uid}-split-mode`
const filterCategoryId = `${uid}-filter-category`
const filterPayerId = `${uid}-filter-payer`
const filterFromId = `${uid}-filter-from`
const filterToId = `${uid}-filter-to`
const filterSortId = `${uid}-filter-sort`

const EMPTY_FILTERS: ExpenseListParams = {
  category: "",
  payerId: "",
  from: "",
  to: "",
  sort: "createdAt",
  order: "desc",
  limit: String(EXPENSE_PAGE_SIZE_DEFAULT),
}

function setFilter<K extends keyof ExpenseListParams>(key: K, value: ExpenseListParams[K]) {
  emit("update:filters", { ...props.filters, [key]: value })
}

/** The sort control is one `<select>` over the (field, order) pair. */
const sortValue = computed({
  get: () => `${props.filters.sort}:${props.filters.order}`,
  set: (value: string) => {
    const [sort, order] = value.split(":") as [ExpenseSortField, ExpenseSortOrder]
    emit("update:filters", { ...props.filters, sort, order })
  },
})

const sortOptions: { value: string; label: string }[] = [
  { value: "createdAt:desc", label: "Recently added" },
  { value: "createdAt:asc", label: "Oldest added" },
  { value: "paidAt:desc", label: "Date, newest first" },
  { value: "paidAt:asc", label: "Date, oldest first" },
  { value: "amount:desc", label: "Amount, highest first" },
  { value: "amount:asc", label: "Amount, lowest first" },
]

const filtersActive = computed(
  () =>
    Boolean(props.filters.category) ||
    Boolean(props.filters.payerId) ||
    Boolean(props.filters.from) ||
    Boolean(props.filters.to),
)

/** A short list does not need six filter controls above it; they wait behind a button. */
const filtersOpen = ref(false)
const filterVisibility = computed(() =>
  expenseFilterVisibility({
    expenseCount: props.summary?.expenseCount ?? 0,
    filtersActive: filtersActive.value,
    opened: filtersOpen.value,
  }),
)
const filterGridId = useId()

function clearFilters() {
  emit("update:filters", { ...EMPTY_FILTERS, sort: props.filters.sort, order: props.filters.order })
}

// ---------------------------------------------------------------------------
// Receipts (#48)
// ---------------------------------------------------------------------------

const receiptInput = ref<HTMLInputElement | null>(null)
const uploadingFor = ref<string | null>(null)
/** The receipt open in the lightbox, if any. */
const openReceipt = ref<ExpenseReceipt | null>(null)
useModalA11y(receiptDialog, {
  isOpen: () => openReceipt.value !== null,
  onClose: () => (openReceipt.value = null),
})
useBodyScrollLock(() => openReceipt.value !== null)
/** Which expense the hidden file input is currently acting for. */
const receiptTargetExpenseId = ref<string | null>(null)

const receiptAccept = RECEIPT_ALLOWED_MIME_TYPES.join(",")

function isImageReceipt(receipt: ExpenseReceipt): boolean {
  return receipt.mimeType.startsWith("image/")
}

function chooseReceipt(expenseId: string) {
  receiptTargetExpenseId.value = expenseId
  receiptInput.value?.click()
}

async function onReceiptChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const expenseId = receiptTargetExpenseId.value
  // Reset immediately: without this, picking the same file twice in a row fires
  // no `change` event and the upload silently does not happen.
  input.value = ""
  if (!file || !expenseId) return

  // The server enforces this too, on the bytes rather than on a claim — this is
  // only so an obvious mistake does not cost an upload.
  if (file.size > RECEIPT_MAX_BYTES) {
    toast.error(`Receipts must be ${RECEIPT_MAX_MB} MB or smaller.`)
    return
  }

  uploadingFor.value = expenseId
  try {
    const body = new FormData()
    body.append("file", file)
    await $fetch(`/api/trips/${props.tripId}/expenses/${expenseId}/attachments`, {
      method: "POST",
      body,
    })
    refresh()
  } catch (e: unknown) {
    console.error("Failed to upload receipt:", e)
    toast.error(reason(e, "Couldn't add that receipt. JPEG, PNG, WebP and PDF files work."))
  } finally {
    uploadingFor.value = null
    receiptTargetExpenseId.value = null
  }
}

/** The lightbox knows the receipt; the endpoint needs the expense too. */
function deleteOpenReceipt() {
  const receipt = openReceipt.value
  if (!receipt) return
  const owner = props.expenses.find((e) => e.attachments.some((a) => a.id === receipt.id))
  if (owner) void deleteReceipt(owner.id, receipt)
}

async function deleteReceipt(expenseId: string, receipt: ExpenseReceipt) {
  const ok = await confirm({
    title: `Delete ${receipt.fileName}?`,
    message: "The expense stays. The receipt can't be brought back.",
    confirmText: "Delete receipt",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/trips/${props.tripId}/expenses/${expenseId}/attachments/${receipt.id}`, {
      method: "DELETE",
    })
    openReceipt.value = null
    refresh()
  } catch (e: unknown) {
    console.error("Failed to delete receipt:", e)
    toast.error(reason(e, "Couldn't delete that receipt. Please try again."))
  }
}

// Form fields
const formDescription = ref("")
const formAmount = ref("")
const formCurrency = ref(props.currencyCode)
const formCategory = ref("food")
const formDate = ref(todayCalendarDate())
const formPaidById = ref<string>("")
const formActivityId = ref<string>("")
const formSplitMode = ref<SplitMode>("equal")
/** Empty = everyone on the trip, which is stored as a NULL `splits`. */
const formParticipantIds = ref<string[]>([])
const formSplitValues = ref<Record<string, string>>({})

// Both come from shared/utils/expense-categories.ts — the same list the server
// validates against, so the picker can't fall out of sync with the enum.
const categories = EXPENSE_CATEGORIES
const splitModes = SPLIT_MODES
// Shared with TripSettingsSheet's trip-currency picker.
const currencies = TRIP_CURRENCIES

const splitModeLabels: Record<SplitMode, string> = {
  equal: "Split equally",
  exact: "Exact amounts",
  shares: "By shares",
  percent: "By percentage",
}

// Every number below is server-computed (#38). This component used to derive
// its own total from `expenses`, TripOverview derived a second one, and
// TripStats a third from a different column entirely.
const totalExpenses = computed(() => props.summary?.total ?? 0)
const budgetNum = computed(() => props.summary?.budget ?? null)
const budgetPercent = computed(() => props.summary?.budgetPercent ?? 0)

const progressBarColor = computed(() => {
  if (budgetPercent.value >= 100) return "bg-red-600"
  if (budgetPercent.value >= 80) return "bg-amber-500"
  return "bg-forest-500"
})

const settlement = computed(() => props.summary?.settlement.balances ?? [])
// Who pays whom (#36) — balances alone left the group doing this by hand.
const transfers = computed(() => props.summary?.settlement.transfers ?? [])
const unattributedTotal = computed(() => props.summary?.settlement.unattributedTotal ?? 0)
/** Planned estimate vs actual spend per activity (#39). */
const plannedVsActual = computed(() => props.summary?.plannedVsActual ?? [])
/** Only worth showing once more than one currency is actually in play (#47). */
const byCurrency = computed(() => {
  const rows = props.summary?.byCurrency ?? []
  return rows.length > 1 ? rows : []
})

/** The people a split may name. */
const splittableMembers = computed(() => props.members ?? [])
const canSplit = computed(() => splittableMembers.value.length > 1)

function toggleParticipant(userId: string) {
  const current = formParticipantIds.value
  formParticipantIds.value = current.includes(userId)
    ? current.filter((id) => id !== userId)
    : [...current, userId]
}

function activityName(activityId: string | null): string {
  if (!activityId) return ""
  return props.activities?.find((a) => a.id === activityId)?.name ?? ""
}

watch(
  () => props.budget,
  (b) => {
    budgetInput.value = b ?? ""
  },
)

// Follow the trip's currency unless the traveler picked another one.
watch(
  () => props.currencyCode,
  (now, before) => {
    if (formCurrency.value === before) formCurrency.value = now
  },
)

function resetForm() {
  formDescription.value = ""
  formAmount.value = ""
  formCurrency.value = props.currencyCode
  formCategory.value = "food"
  formDate.value = todayCalendarDate()
  formPaidById.value = ""
  formActivityId.value = ""
  formSplitMode.value = "equal"
  formParticipantIds.value = []
  formSplitValues.value = {}
  editingExpenseId.value = null
}

/** A stored `split_mode` is plain text; anything unrecognised means "equal". */
function toSplitMode(value: string): SplitMode {
  return SPLIT_MODES.find((mode) => mode === value) ?? "equal"
}

/**
 * The stored splits are resolved *amounts*, expressed in whatever unit the
 * chosen mode speaks: `exact` wants money, `shares` takes any proportional
 * weight (so the amounts themselves do), and `percent` wants each amount's
 * share of the old total. Converting rather than forcing the form into `exact`
 * is what makes "change the amount of a 3-way percent split" possible at all —
 * percentages and shares are relative, so they survive a new total untouched.
 */
function splitValuesForForm(
  splits: Record<string, string>,
  mode: SplitMode,
  currencyCode: string,
): Record<string, string> {
  const entries = Object.entries(splits)
  if (mode === "percent") {
    const minors = entries.map(([, text]) => toMinorUnits(text, currencyCode) ?? 0)
    const total = minors.reduce((sum, v) => sum + v, 0)
    if (total > 0) {
      return Object.fromEntries(
        entries.map(([userId], i) => [userId, (((minors[i] ?? 0) / total) * 100).toFixed(2)]),
      )
    }
  }
  // `exact` and `shares` both read the stored amounts directly.
  return Object.fromEntries(entries)
}

/** The button that opened the form, so closing it gives focus back. */
let opener = addButtonId

const editingName = computed(
  () => props.expenses.find((e) => e.id === editingExpenseId.value)?.description ?? "expense",
)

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
  document.getElementById(opener)?.focus()
}

function startAdd() {
  resetForm()
  openForm(addButtonId)
}

async function openBudget() {
  budgetInput.value = (props.budget ?? "").replace(/\.00$/, "")
  editingBudget.value = true
  await nextTick()
  budgetField.value?.focus()
}

async function closeBudget() {
  editingBudget.value = false
  await nextTick()
  document.getElementById(budgetButtonId)?.focus()
}

function reason(e: unknown, fallback: string) {
  return humanMessage((e as { data?: { message?: string } }).data?.message, fallback)
}

function startEdit(expense: Expense) {
  editingExpenseId.value = expense.id
  formDescription.value = expense.description
  // The paid amount and its currency, not the converted view — editing must
  // never quietly replace what the user typed with a projection of it.
  formAmount.value = expense.amount
  formCurrency.value = expense.currencyCode ?? props.currencyCode
  formCategory.value = expense.category
  // paidAt is already a plain YYYY-MM-DD calendar date — parsing it into a
  // Date and back reintroduced the UTC/local shift this column exists to avoid.
  formDate.value = expense.paidAt ?? ""
  formPaidById.value = expense.paidById ?? ""
  formActivityId.value = expense.activityId ?? ""
  // Restore the mode the expense was actually split with. Forcing every edit
  // back into `exact` pre-filled with the old resolved amounts meant those
  // amounts summed to the OLD total, so changing the amount failed the exact
  // -sum check on every save with no way out of the form.
  if (expense.splits) {
    const mode = toSplitMode(expense.splitMode)
    formSplitMode.value = mode
    formParticipantIds.value = Object.keys(expense.splits)
    formSplitValues.value = splitValuesForForm(
      expense.splits,
      mode,
      expense.currencyCode ?? props.currencyCode,
    )
  } else {
    formSplitMode.value = "equal"
    formParticipantIds.value = []
    formSplitValues.value = {}
  }
  openForm(`edit-expense-${expense.id}`)
}

/**
 * An `exact` split is a list of amounts that must add up to the expense total,
 * so changing the amount invalidates it: the save 400s with a generic error and
 * the form offers no way out. Re-scale the amounts onto the new total instead,
 * keeping the proportions the user chose, so what is on screen is always a
 * valid split of the amount above it. `percent` and `shares` are relative and
 * need no fix-up, which is exactly why `startEdit` no longer forces `exact`.
 */
watch(formAmount, (amount) => {
  if (formSplitMode.value !== "exact") return
  const ids = formParticipantIds.value
  if (ids.length === 0) return
  const currency = formCurrency.value || props.currencyCode
  const target = toMinorUnits(String(amount), currency)
  if (target == null || target <= 0) return

  const current = ids.map(
    (id) => toMinorUnits(String(formSplitValues.value[id] ?? "0"), currency) ?? 0,
  )
  const currentTotal = current.reduce((sum, v) => sum + v, 0)
  if (currentTotal === target) return

  const scaled =
    currentTotal > 0
      ? current.map((v) => Math.round((v * target) / currentTotal))
      : ids.map(() => Math.floor(target / ids.length))
  // Rounding can leave the total a unit or two short; the residue goes to the
  // first participant so the form adds up exactly rather than nearly.
  scaled[0] = (scaled[0] ?? 0) + (target - scaled.reduce((sum, v) => sum + v, 0))

  formSplitValues.value = Object.fromEntries(
    ids.map((id, i) => [id, fromMinorUnits(scaled[i] ?? 0, currency)]),
  )
})

const toast = useToast()

async function saveBudget() {
  if (savingBudget.value) return
  savingBudget.value = true
  try {
    await $fetch(`/api/trips/${props.tripId}`, {
      method: "PUT",
      body: { budget: budgetInput.value || null },
    })
    toast.success(budgetInput.value ? "Budget saved." : "Budget removed.")
    emit("budgetUpdated")
    await closeBudget()
  } catch (e: unknown) {
    console.error("Failed to save budget:", e)
    toast.error(reason(e, "Couldn't save the budget. Please try again."))
  } finally {
    savingBudget.value = false
  }
}

async function submitExpense() {
  if (!formDescription.value.trim() || !formAmount.value) return
  if (submittingExpense.value) return
  submittingExpense.value = true
  try {
    const body: Record<string, unknown> = {
      description: formDescription.value,
      amount: String(formAmount.value),
      currencyCode: formCurrency.value || undefined,
      category: formCategory.value,
      paidAt: formDate.value || undefined,
      paidById: formPaidById.value || undefined,
      activityId: formActivityId.value || null,
    }

    // Omitting the participant list means "everyone on the trip", which the
    // server stores as a NULL `splits` so the expense keeps following the
    // roster. Only send a split when the user actually narrowed it.
    if (canSplit.value && formParticipantIds.value.length > 0) {
      body.splitMode = formSplitMode.value
      body.participantIds = formParticipantIds.value
      if (formSplitMode.value !== "equal") {
        body.splitValues = Object.fromEntries(
          formParticipantIds.value.map((id) => [id, Number(formSplitValues.value[id] ?? 0)]),
        )
      }
    } else if (editingExpenseId.value) {
      // Clearing the participants on an edit has to actively reset the stored
      // split, or the old one silently survives against the new amount.
      body.splitMode = "equal"
      body.participantIds = []
    }

    if (editingExpenseId.value) {
      await $fetch(`/api/trips/${props.tripId}/expenses/${editingExpenseId.value}`, {
        method: "PUT",
        body,
      })
    } else {
      await $fetch(`/api/trips/${props.tripId}/expenses`, {
        method: "POST",
        body,
      })
    }
    toast.success(editingExpenseId.value ? "Expense saved." : "Expense added.")
    refresh()
    await closeForm()
  } catch (e: unknown) {
    console.error("Failed to save expense:", e)
    toast.error(reason(e, "Couldn't save the expense. Please try again."))
  } finally {
    submittingExpense.value = false
  }
}

const { confirm } = useConfirm()

async function deleteExpense(expense: Expense) {
  const ok = await confirm({
    title: `Delete ${expense.description}?`,
    message: expense.attachments.length
      ? "Its receipts go with it, and the totals change for everyone. This can't be undone."
      : "The totals change for everyone on the trip. This can't be undone.",
    confirmText: "Delete expense",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/trips/${props.tripId}/expenses/${expense.id}`, {
      method: "DELETE",
    })
    toast.success("Expense deleted.")
    refresh()
    document.getElementById(addButtonId)?.focus()
  } catch (e: unknown) {
    console.error("Failed to delete expense:", e)
    toast.error(reason(e, "Couldn't delete the expense. Please try again."))
  }
}

const { format: formatCurrencyRaw } = useCurrencyFormat(() => props.currencyCode)

function formatCurrency(amount: number): string {
  // Every number on this tab goes through here, so a trip whose own currency
  // code is unrecognised must degrade rather than throw out of the render.
  try {
    return formatCurrencyRaw(amount)
  } catch {
    return `${amount} ${props.currencyCode}`
  }
}

/**
 * Render a paid amount in the currency it was paid in — not the trip's.
 * `useCurrencyFormat` is bound to one code, and the whole point of #47 is that
 * an expense no longer has to share the trip's.
 *
 * `Intl.NumberFormat` throws a RangeError on a currency code it does not know,
 * and this runs inside the render path: one row holding "1a3" (which the old
 * `z.string().length(3)` validation happily accepted) blanked the entire
 * expenses tab for every member of the trip, with no UI left to delete the
 * offending row. An unknown code now degrades to "amount CODE" instead.
 */
function formatPaid(expense: Expense): string {
  const amount = parseFloat(expense.amount)
  const code = expense.currencyCode
  // No recorded currency = a legacy row of unknown provenance. Asserting a
  // symbol over it would be a guess, so show the trip-currency figure instead.
  if (code == null)
    return formatCurrency(parseFloat(expense.amountInTripCurrency ?? expense.amount))
  if (!Number.isFinite(amount)) return `${expense.amount} ${code}`
  const digits = currencyDecimals(code)
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount)
  } catch {
    return `${amount.toFixed(digits)} ${code}`
  }
}

/** The trip-currency view, shown only when it differs from what was paid. */
function formatConverted(expense: Expense): string | null {
  if (expense.currencyCode == null) return null
  if (expense.currencyCode === props.currencyCode) return null
  if (expense.amountInTripCurrency == null) return null
  return formatCurrency(parseFloat(expense.amountInTripCurrency))
}

function getMemberName(userId: string | null): string {
  if (!userId || !props.members) return ""
  const member = props.members.find((m) => m.userId === userId)
  return member?.user.name ?? ""
}
</script>

<template>
  <div class="space-y-6">
    <!-- Budget section -->
    <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-semibold text-sand-900">Budget</h3>
        <AppButton
          look="quiet"
          :icon="budgetNum ? 'lucide:pencil' : 'lucide:plus'"
          v-if="!readonly && !editingBudget"
          :id="budgetButtonId"
          class="-mr-2"
          @click="openBudget"
        >
          {{ budgetNum ? "Edit budget" : "Set budget" }}
        </AppButton>
      </div>

      <form
        v-if="editingBudget && !readonly"
        class="mt-2"
        @submit.prevent="saveBudget"
        @keydown.esc="closeBudget"
      >
        <label :for="`${uid}-budget`" class="mb-1 block text-sm font-medium text-sand-700">
          Budget in {{ currencyCode }}
        </label>
        <div class="flex flex-wrap gap-2">
          <input
            :id="`${uid}-budget`"
            ref="budgetField"
            v-model="budgetInput"
            type="text"
            inputmode="decimal"
            placeholder="e.g. 2000"
            class="block min-h-11 min-w-0 basis-full rounded-lg sm:flex-1 sm:basis-0 border border-sand-300 px-3 py-2 text-sm input-focus"
          />
          <AppButton type="submit" :loading="savingBudget" loading-text="Saving…"
            >Save budget</AppButton
          >
          <AppButton look="quiet" @click="closeBudget">Cancel</AppButton>
        </div>
        <p v-if="budgetNum" class="mt-1 text-sm text-sand-600">
          Leave it empty to remove the budget.
        </p>
      </form>

      <div class="mt-3">
        <div class="flex items-baseline justify-between">
          <p class="text-sm text-sand-600">
            Total:
            <span class="font-semibold text-sand-900 tabular-nums">
              {{ formatCurrency(totalExpenses) }}
            </span>
          </p>
          <p v-if="budgetNum" class="text-sm text-sand-500 tabular-nums">
            Budget: {{ formatCurrency(budgetNum) }}
          </p>
        </div>

        <div v-if="budgetNum" class="mt-2">
          <div class="h-2 w-full rounded-full bg-sand-200">
            <div
              class="h-2 rounded-full transition-all"
              :class="progressBarColor"
              :style="{ width: `${Math.min(budgetPercent, 100)}%` }"
            />
          </div>
          <p class="mt-1 text-sm text-sand-500 tabular-nums">
            {{ budgetPercent.toFixed(0) }}% used
          </p>
        </div>
      </div>
    </div>

    <!-- Settlement summary (only for group trips with paid-by data) -->
    <div
      v-if="settlement.length > 0 || unattributedTotal > 0"
      class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6"
    >
      <h3 class="text-base font-semibold text-sand-900">Settlement</h3>

      <!-- Who pays whom. Balances alone left the group working the transfers
           out by hand, which is the chore this feature exists to remove. -->
      <div v-if="transfers.length > 0" class="mt-3 space-y-2">
        <p class="text-sm font-medium text-sand-700">Settle up</p>
        <div
          v-for="t in transfers"
          :key="`${t.fromUserId}-${t.toUserId}`"
          class="flex items-center justify-between rounded-xl bg-sand-50 px-3 py-2 text-sm"
        >
          <span class="text-sand-700">
            <span class="font-medium text-sand-900">{{ t.fromName }}</span>
            pays
            <span class="font-medium text-sand-900">{{ t.toName }}</span>
          </span>
          <span class="font-semibold tabular-nums text-sand-900">
            {{ formatCurrency(t.amount) }}
          </span>
        </div>
      </div>

      <p v-if="settlement.length > 0" class="mt-4 text-sm font-medium text-sand-700">Balances</p>
      <div v-if="settlement.length > 0" class="mt-2 space-y-2">
        <div
          v-for="person in settlement"
          :key="person.userId"
          class="flex items-center justify-between text-sm"
        >
          <span class="text-sand-700">{{ person.name }}</span>
          <span
            class="font-medium tabular-nums"
            :class="person.balance > 0 ? 'text-forest-600' : 'text-red-700'"
          >
            {{ person.balance > 0 ? "is owed" : "owes" }}
            {{ formatCurrency(Math.abs(person.balance)) }}
          </span>
        </div>
      </div>
      <!-- Without this the settlement silently ignores these expenses while the
           total above still counts them, and the two numbers never reconcile. -->
      <p
        v-if="unattributedTotal > 0"
        class="mt-3 border-t border-sand-100 pt-3 text-sm text-sand-500"
      >
        {{ formatCurrency(unattributedTotal) }} isn't counted here because nobody is recorded as
        paying.
        <template v-if="!readonly">Edit those expenses to set who paid.</template>
      </p>
    </div>

    <!-- Breakdown: the currencies actually paid in (only once there is more
         than one) and planned estimate vs actual per activity. Reference
         detail, so it starts folded. -->
    <details
      v-if="byCurrency.length > 0 || plannedVsActual.length > 0"
      class="group rounded-2xl border border-sand-200 bg-white"
    >
      <summary
        class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 py-3 text-base font-semibold sm:px-6 text-sand-900 focus-ring [&::-webkit-details-marker]:hidden"
      >
        Breakdown
        <Icon
          name="lucide:chevron-down"
          class="h-4 w-4 shrink-0 text-sand-500 transition-transform group-open:rotate-180"
        />
      </summary>
      <div class="space-y-5 px-4 pb-6 sm:px-6">
        <div v-if="byCurrency.length > 0">
          <h4 class="text-sm font-medium text-sand-700">Currencies</h4>
          <div class="mt-2 space-y-2">
            <div
              v-for="row in byCurrency"
              :key="row.currencyCode"
              class="flex items-center justify-between text-sm"
            >
              <span class="text-sand-700">{{ row.currencyCode }}</span>
              <span class="tabular-nums text-sand-600">
                {{ row.amount }} {{ row.currencyCode }}
                <span class="text-sand-700">=</span>
                <span class="font-medium text-sand-900">
                  {{ formatCurrency(row.amountInTripCurrency) }}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div v-if="plannedVsActual.length > 0">
          <h4 class="text-sm font-medium text-sand-700">Planned vs actual</h4>
          <div class="mt-2 space-y-2">
            <div
              v-for="row in plannedVsActual"
              :key="row.activityId"
              class="flex items-center justify-between gap-3 text-sm"
            >
              <div class="min-w-0">
                <p class="truncate text-sand-800">{{ row.name }}</p>
                <p class="text-sm text-sand-500">Day {{ row.dayNumber }}</p>
              </div>
              <div class="shrink-0 text-right tabular-nums">
                <p class="text-sm text-sand-600">
                  est. {{ formatCurrency(row.planned) }} · actual
                  {{ formatCurrency(row.actual) }}
                </p>
                <p
                  class="text-sm font-medium"
                  :class="row.variance > 0 ? 'text-red-700' : 'text-forest-600'"
                >
                  {{ row.variance > 0 ? "+" : "" }}{{ formatCurrency(row.variance) }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </details>

    <!-- Expenses section -->
    <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-base font-semibold text-sand-900">Expenses</h3>
        <AppButton
          v-if="!readonly && !showAddForm"
          :id="addButtonId"
          look="primary"
          icon="lucide:plus"
          @click="startAdd"
        >
          Add expense
        </AppButton>
      </div>

      <!-- Add/Edit form -->
      <form
        v-if="showAddForm && !readonly"
        class="mt-4 space-y-4 border-b border-sand-100 pb-5"
        @submit.prevent="submitExpense"
        @keydown.esc="closeForm"
      >
        <h4
          ref="formHeading"
          tabindex="-1"
          class="text-sm font-semibold text-sand-900 focus:outline-none"
        >
          {{ editingExpenseId ? `Edit ${editingName}` : "New expense" }}
        </h4>
        <div>
          <label :for="descriptionId" class="mb-1 block text-sm font-medium text-sand-700">
            Description
          </label>
          <input
            :id="descriptionId"
            v-model="formDescription"
            type="text"
            placeholder="e.g. Dinner at Ichiran"
            required
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          />
        </div>
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <label :for="amountId" class="mb-1 block text-sm font-medium text-sand-700">
              Amount
            </label>
            <input
              :id="amountId"
              v-model="formAmount"
              type="number"
              step="0.01"
              inputmode="decimal"
              placeholder="0.00"
              required
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div>
            <!-- What was actually paid, in the currency it was paid in. The
                 trip currency is a reporting projection, not a constraint. -->
            <label :for="currencyId" class="mb-1 block text-sm font-medium text-sand-700">
              Currency
            </label>
            <select
              :id="currencyId"
              v-model="formCurrency"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            >
              <option v-for="c in currencies" :key="c.code" :value="c.code">
                {{ c.code }}
              </option>
            </select>
          </div>
          <div class="col-span-2 sm:col-span-1">
            <label :for="categoryId" class="mb-1 block text-sm font-medium text-sand-700">
              Category
            </label>
            <select
              :id="categoryId"
              v-model="formCategory"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            >
              <option v-for="cat in categories" :key="cat" :value="cat">
                {{ formatType(cat) }}
              </option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label :for="dateId" class="mb-1 block text-sm font-medium text-sand-700">Date</label>
            <input
              :id="dateId"
              v-model="formDate"
              type="date"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            />
          </div>
          <div v-if="members && members.length > 1">
            <label :for="paidById" class="mb-1 block text-sm font-medium text-sand-700">
              Who paid?
            </label>
            <select
              :id="paidById"
              v-model="formPaidById"
              class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
            >
              <option value="">Not recorded</option>
              <option v-for="m in members" :key="m.userId" :value="m.userId">
                {{ m.user.name }}
              </option>
            </select>
          </div>
        </div>
        <!-- Link to a planned activity so estimate and actual can meet (#39). -->
        <div v-if="activities && activities.length > 0">
          <label :for="activityFieldId" class="mb-1 block text-sm font-medium text-sand-700">
            Activity (optional)
          </label>
          <select
            :id="activityFieldId"
            v-model="formActivityId"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          >
            <option value="">Not linked to an activity</option>
            <option v-for="a in activities" :key="a.id" :value="a.id">
              {{ a.name }}
            </option>
          </select>
        </div>

        <!-- Who actually shared this. Leaving it untouched means everyone,
             which is what the tracker used to assume unconditionally (#35). -->
        <div v-if="canSplit" class="rounded-xl border border-sand-200 p-3">
          <label :for="splitModeId" class="mb-1 block text-sm font-medium text-sand-700">
            Split
          </label>
          <select
            :id="splitModeId"
            v-model="formSplitMode"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          >
            <option v-for="mode in splitModes" :key="mode" :value="mode">
              {{ splitModeLabels[mode] }}
            </option>
          </select>

          <p class="mt-2 text-sm text-sand-500">
            {{
              formParticipantIds.length === 0
                ? formSplitMode === "equal"
                  ? "Shared by everyone on the trip. Pick people to narrow it."
                  : "Pick who shares this to set each part. Until then it's split equally."
                : `Shared by ${formParticipantIds.length} of ${splittableMembers.length}.`
            }}
          </p>

          <div class="mt-1">
            <div
              v-for="m in splittableMembers"
              :key="m.userId"
              class="flex items-center justify-between gap-2"
            >
              <label class="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-sm text-sand-700">
                <input
                  type="checkbox"
                  :checked="formParticipantIds.includes(m.userId)"
                  class="h-5 w-5 shrink-0 accent-(--color-cta) focus-ring"
                  @change="toggleParticipant(m.userId)"
                />
                <span class="truncate">{{ m.user.name }}</span>
              </label>
              <input
                v-if="formSplitMode !== 'equal' && formParticipantIds.includes(m.userId)"
                v-model="formSplitValues[m.userId]"
                type="number"
                inputmode="decimal"
                step="0.01"
                min="0"
                :aria-label="`${m.user.name}: ${splitModeLabels[formSplitMode]}`"
                :placeholder="
                  formSplitMode === 'percent'
                    ? '%'
                    : formSplitMode === 'shares'
                      ? 'shares'
                      : 'amount'
                "
                class="min-h-11 w-24 shrink-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
              />
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <AppButton
            type="submit"
            look="primary"
            :loading="submittingExpense"
            loading-text="Saving…"
          >
            {{ editingExpenseId ? "Save expense" : "Add expense" }}
          </AppButton>
          <AppButton look="quiet" @click="closeForm">Cancel</AppButton>
        </div>
      </form>

      <div
        v-if="filterVisibility.showToggle || filteredCount > 0"
        class="-ml-2 mt-2 flex flex-wrap items-center"
      >
        <AppButton
          v-if="filterVisibility.showToggle"
          look="quiet"
          icon="lucide:list-filter"
          :aria-expanded="filtersOpen"
          :aria-controls="filterGridId"
          @click="filtersOpen = !filtersOpen"
        >
          Filter and sort
        </AppButton>
        <AppButton
          v-if="filteredCount > 0"
          look="quiet"
          icon="lucide:download"
          @click="emit('exportCsv')"
        >
          Export CSV
        </AppButton>
      </div>

      <!-- Filter / sort bar (#49). Every control below is a query parameter on
           the list endpoint; nothing here filters an array in the browser. -->
      <div
        v-if="filterVisibility.showGrid"
        :id="filterGridId"
        class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        <div>
          <label :for="filterCategoryId" class="mb-1 block text-sm font-medium text-sand-700">
            Category
          </label>
          <select
            :id="filterCategoryId"
            :value="filters.category"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-2 text-sm input-focus"
            @change="setFilter('category', ($event.target as HTMLSelectElement).value)"
          >
            <option value="">All categories</option>
            <option v-for="cat in categories" :key="cat" :value="cat">
              {{ formatType(cat) }}
            </option>
          </select>
        </div>

        <div v-if="members && members.length > 1">
          <label :for="filterPayerId" class="mb-1 block text-sm font-medium text-sand-700">
            Paid by
          </label>
          <select
            :id="filterPayerId"
            :value="filters.payerId"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-2 text-sm input-focus"
            @change="setFilter('payerId', ($event.target as HTMLSelectElement).value)"
          >
            <option value="">Anyone</option>
            <option v-for="m in members" :key="m.userId" :value="m.userId">
              {{ m.user.name }}
            </option>
            <option value="none">No payer recorded</option>
          </select>
        </div>

        <div>
          <label :for="filterSortId" class="mb-1 block text-sm font-medium text-sand-700">
            Sort
          </label>
          <select
            :id="filterSortId"
            v-model="sortValue"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-2 text-sm input-focus"
          >
            <option v-for="option in sortOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>

        <div>
          <label :for="filterFromId" class="mb-1 block text-sm font-medium text-sand-700">
            From
          </label>
          <input
            :id="filterFromId"
            :value="filters.from"
            type="date"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-2 text-sm input-focus"
            @change="setFilter('from', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div>
          <label :for="filterToId" class="mb-1 block text-sm font-medium text-sand-700">To</label>
          <input
            :id="filterToId"
            :value="filters.to"
            type="date"
            class="block min-h-11 w-full min-w-0 rounded-lg border border-sand-300 px-2 text-sm input-focus"
            @change="setFilter('to', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div v-if="filtersActive" class="flex items-end">
          <AppButton block @click="clearFilters"> Clear filters </AppButton>
        </div>
      </div>

      <!-- What the filter selected. The trip's own total stays above, server
           computed and unfiltered — a budget or settlement derived from a
           subset of the expenses would be wrong, not merely narrower. -->
      <p v-if="filtersActive" class="mt-2 text-sm text-sand-500 tabular-nums">
        {{ filteredCount }} matching {{ filteredCount === 1 ? "expense" : "expenses" }} ·
        {{ formatCurrency(filteredTotal) }}
        <span class="text-sand-700">(trip total above is unfiltered)</span>
      </p>

      <!-- Expense list -->
      <div v-if="expenses?.length" class="mt-4 space-y-2">
        <div
          v-for="expense in expenses"
          :key="expense.id"
          class="rounded-xl border border-sand-200 px-3 py-2"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="break-words text-sm font-medium text-sand-900">{{ expense.description }}</p>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-sand-500">
                <span
                  class="inline-block rounded-full px-2 py-0.5 text-sm font-medium"
                  :class="expenseCategoryBadgeClasses(expense.category)"
                >
                  {{ formatType(expense.category) }}
                </span>
                <!-- Rendered from the date parts directly: <NuxtTime> resolves in
                   the viewer's timezone, which re-introduces the off-by-one. -->
                <span v-if="expense.paidAt">{{ formatCalendarDate(expense.paidAt) }}</span>
                <span
                  v-if="expense.paidById && members && members.length > 1"
                  class="text-sand-600"
                >
                  Paid by {{ getMemberName(expense.paidById) }}
                </span>
                <span v-if="expense.activityId" class="text-sand-700">
                  {{ activityName(expense.activityId) }}
                </span>
                <span v-if="expense.splits" class="text-sand-700">
                  Split {{ Object.keys(expense.splits).length }} ways
                </span>
              </div>
            </div>
            <div class="shrink-0">
              <span class="block text-right">
                <!-- What was paid, in the currency paid. The converted figure is
                     secondary and never replaces it. -->
                <span class="block text-sm font-semibold text-sand-900 tabular-nums">
                  {{ formatPaid(expense) }}
                </span>
                <span
                  v-if="formatConverted(expense)"
                  class="block text-sm text-sand-500 tabular-nums"
                >
                  {{ formatConverted(expense) }}
                </span>
              </span>
            </div>
          </div>

          <!-- Receipts (#48). Served from our own origin and gated on trip
               membership — never from the public share link. -->
          <div
            v-if="expense.attachments.length > 0 || !readonly"
            class="mt-1 flex flex-wrap items-center gap-1"
          >
            <button
              v-for="receipt in expense.attachments"
              :key="receipt.id"
              type="button"
              class="group relative overflow-hidden rounded-lg border border-sand-200 focus-ring"
              :title="receipt.fileName"
              :aria-label="`Open receipt ${receipt.fileName}`"
              @click="openReceipt = receipt"
            >
              <img
                v-if="isImageReceipt(receipt)"
                :src="receipt.url"
                :alt="receipt.fileName"
                class="h-11 w-11 object-cover"
                loading="lazy"
              />
              <span
                v-else
                class="flex h-11 w-16 items-center justify-center gap-1 bg-sand-50 text-sm font-medium text-sand-600"
              >
                <Icon name="lucide:file-text" class="h-3.5 w-3.5" />
                PDF
              </span>
            </button>

            <AppButton
              v-if="!readonly"
              look="quiet"
              icon="lucide:paperclip"
              class="-ml-2"
              :loading="uploadingFor === expense.id"
              loading-text="Uploading…"
              @click="chooseReceipt(expense.id)"
            >
              Add receipt
            </AppButton>
            <div v-if="!readonly" class="ml-auto flex">
              <AppButton
                :id="`edit-expense-${expense.id}`"
                look="quiet"
                icon="lucide:pencil"
                :label="`Edit ${expense.description}`"
                @click="startEdit(expense)"
              />
              <AppButton
                look="quiet-danger"
                icon="lucide:trash-2"
                :label="`Delete ${expense.description}`"
                @click="deleteExpense(expense)"
              />
            </div>
          </div>
        </div>
      </div>

      <p v-else class="mt-3 text-sm text-sand-700">
        {{
          filtersActive
            ? "No expenses match these filters."
            : readonly
              ? "No expenses yet."
              : "Add what you spend to see the total and who owes whom."
        }}
      </p>

      <!-- One input for the whole list; `chooseReceipt` records which row it
           is acting for. -->
      <input
        ref="receiptInput"
        type="file"
        class="hidden"
        :accept="receiptAccept"
        @change="onReceiptChosen"
      />

      <!-- Receipt lightbox. A PDF is not embedded: it opens in its own tab,
           where the browser's own viewer handles it. -->
      <div
        v-if="openReceipt"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
        role="dialog"
        aria-modal="true"
        :aria-label="openReceipt.fileName"
        @click.self="openReceipt = null"
      >
        <div
          ref="receiptDialog"
          tabindex="-1"
          class="max-h-full w-full max-w-2xl overflow-auto rounded-2xl bg-white p-4 focus:outline-none"
        >
          <div class="flex items-center justify-between gap-3">
            <p class="min-w-0 truncate text-sm font-medium text-sand-900">
              {{ openReceipt.fileName }}
            </p>
            <AppButton
              look="quiet"
              icon="lucide:x"
              class="shrink-0"
              label="Close receipt"
              @click="openReceipt = null"
            />
          </div>

          <img
            v-if="isImageReceipt(openReceipt)"
            :src="openReceipt.url"
            :alt="openReceipt.fileName"
            class="mt-3 max-h-[70dvh] w-full rounded-lg object-contain"
          />
          <AppButton
            v-else
            class="mt-3"
            icon="lucide:external-link"
            :href="openReceipt.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open PDF
          </AppButton>

          <div v-if="!readonly" class="mt-4 flex justify-end">
            <AppButton look="quiet-danger" @click="deleteOpenReceipt"> Delete receipt </AppButton>
          </div>
        </div>
      </div>

      <!-- Cursor pagination (#49): the rows above are one page, not the trip. -->
      <div v-if="hasMore" class="mt-3 text-center">
        <AppButton :loading="loadingMore" loading-text="Loading…" @click="emit('loadMore')">
          {{ `Load more (${filteredCount - expenses.length} left)` }}
        </AppButton>
      </div>
    </div>
  </div>
</template>
