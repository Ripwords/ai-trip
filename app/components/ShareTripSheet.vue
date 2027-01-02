<script setup lang="ts">
import { formatGuestCode, type GuestLevel, type ShareSettings } from "#shared/utils/guest-access"
import { deviceShare, sendLink } from "../utils/send-link"

const props = defineProps<{ open: boolean; tripId: string; tripName: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()

const panel = ref<HTMLElement | null>(null)
const isOpen = computed(() => props.open)
useModalA11y(panel, { isOpen, onClose: () => emit("close") })
useBodyScrollLock(isOpen)

const uid = useId()
const toast = useToast()
const { confirm } = useConfirm()
const dayjs = useDayjs()

const LEVELS: { value: GuestLevel; label: string; detail: string }[] = [
  { value: "plan", label: "See the plan", detail: "Days and places only." },
  {
    value: "view",
    label: "See everything",
    detail: "Also hotels, bookings, notes and costs. They can't change anything.",
  },
  {
    value: "edit",
    label: "Edit the plan",
    detail: "See everything, and add, move, change and delete stops.",
  },
]

const {
  data: share,
  status,
  refresh,
} = useLazyFetch<ShareSettings>(`/api/trips/${props.tripId}/share`, {
  server: false,
  immediate: false,
})

const needsCode = ref(true)
const level = ref<GuestLevel>("plan")
const expiry = ref<"30d" | "never">("30d")
const saving = ref(false)
const copyBlocked = ref(false)

const live = computed(() => !!share.value?.shareToken)
const url = computed(() =>
  share.value?.shareToken ? `${window.location.origin}/shared/${share.value.shareToken}` : "",
)
const code = computed(() => (share.value?.guests ? formatGuestCode(share.value.guests.code) : ""))

/** The choices on screen follow what is saved. */
function showSaved() {
  if (!share.value?.shareToken) return
  needsCode.value = share.value.guests !== null
  level.value = share.value.guests?.level ?? "plan"
}

// Immediate, because a quick tap opens this before its code has arrived.
watch(
  isOpen,
  async (open) => {
    if (!open) return
    copyBlocked.value = false
    await refresh()
    showSaved()
  },
  { immediate: true },
)

async function save(body: { guestLevel: GuestLevel | null; expiry?: "30d" | "never" }) {
  saving.value = true
  try {
    share.value = await $fetch<ShareSettings>(`/api/trips/${props.tripId}/share`, {
      method: "PUT",
      body,
    })
    emit("changed")
    return true
  } catch (e: unknown) {
    console.error("Failed to save sharing:", e)
    toast.error("Couldn't change the sharing. Please try again.")
    return false
  } finally {
    saving.value = false
    showSaved()
  }
}

async function create() {
  await save({ guestLevel: needsCode.value ? level.value : null, expiry: expiry.value })
}

async function changeWho() {
  if (!live.value) return
  if (!needsCode.value) {
    const ok = await confirm({
      title: "Open it to anyone with the link?",
      message:
        "They see days and places only, without a code. Guests who joined with the code lose their access.",
      confirmText: "Open it to anyone",
    })
    if (!ok) return showSaved()
  }
  if (await save({ guestLevel: needsCode.value ? level.value : null })) {
    toast.success(
      needsCode.value ? "The link now needs a code." : "Anyone with the link can now see the plan.",
    )
  }
}

async function changeLevel() {
  if (!live.value) return
  if (await save({ guestLevel: level.value })) {
    toast.success("Saved. This applies to guests who already joined too.")
  }
}

async function changeExpiry() {
  const next = share.value?.expiresAt ? "never" : "30d"
  await save({ guestLevel: share.value?.guests?.level ?? null, expiry: next })
}

const canSend = import.meta.client && deviceShare() !== undefined

async function send() {
  const text = code.value ? `${url.value}\nCode: ${code.value}` : url.value
  const share = deviceShare()
  const sent = await sendLink(
    { title: props.tripName, url: url.value },
    {
      share: share && code.value ? () => navigator.share({ title: props.tripName, text }) : share,
      copy: () => copyText(text),
    },
  )
  copyBlocked.value = sent === "blocked"
  if (sent === "copied") toast.success(code.value ? "Link and code copied." : "Link copied.")
}

async function newCode() {
  const ok = await confirm({
    title: "Change the code?",
    message: "The old code stops working. Guests who already joined stay in.",
    confirmText: "Change the code",
  })
  if (!ok) return
  try {
    share.value = await $fetch<ShareSettings>(`/api/trips/${props.tripId}/share/code`, {
      method: "POST",
    })
    toast.success("The code has changed.")
  } catch (e: unknown) {
    console.error("Failed to change the code:", e)
    toast.error("Couldn't change the code. Please try again.")
  }
}

async function stop() {
  const ok = await confirm({
    title: "Stop sharing?",
    message: share.value?.guests
      ? "The link and code stop working, and guests lose their access. Members stay."
      : "The link stops working. Members stay.",
    confirmText: "Stop sharing",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/trips/${props.tripId}/share`, { method: "DELETE" })
    toast.success("Sharing is off.")
    emit("changed")
    emit("close")
  } catch (e: unknown) {
    console.error("Failed to stop sharing:", e)
    toast.error("Couldn't stop sharing. Please try again.")
  }
}

const choiceClass =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-terra-400"
const chosen = (on: boolean) => (on ? "border-terra-400 bg-terra-50" : "border-sand-200")
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[70] flex items-end justify-center pb-[var(--keyboard-inset,0px)] sm:items-center"
      >
        <div class="fixed inset-0 bg-black/40" @click="emit('close')" />
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="`${uid}-title`"
          tabindex="-1"
          class="sheet relative z-10 max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 [--sheet-pad:1.25rem] shadow-2xl sm:mx-4 sm:max-w-md sm:rounded-2xl"
        >
          <div class="flex items-center justify-between gap-3">
            <h2 :id="`${uid}-title`" class="min-w-0 font-display text-lg text-sand-900">
              Share this trip
            </h2>
            <AppButton
              look="quiet"
              icon="lucide:x"
              label="Close"
              class="-mr-2"
              @click="emit('close')"
            />
          </div>

          <div v-if="!share && status === 'error'" role="alert" class="mt-3 space-y-3">
            <p class="text-sm text-sand-700">Couldn't load the sharing settings.</p>
            <AppButton @click="refresh()">Try again</AppButton>
          </div>
          <p v-else-if="!share" role="status" class="mt-3 text-sm text-sand-600">Loading…</p>

          <template v-else>
            <div v-if="live" class="mt-3 rounded-xl border border-sand-200 bg-sand-50 p-4">
              <template v-if="code">
                <p class="text-sm text-sand-700">Guests open the link and enter this code:</p>
                <div class="mt-1 flex flex-wrap items-center justify-between gap-x-3">
                  <p
                    class="select-all whitespace-nowrap font-mono text-2xl font-semibold tracking-wider text-sand-900"
                  >
                    {{ code }}
                  </p>
                  <AppButton look="quiet" class="-mr-2" @click="newCode">Change code</AppButton>
                </div>
              </template>
              <p v-else class="text-sm text-sand-700">
                Anyone with the link can see the plan. No code needed.
              </p>
              <AppButton
                look="primary"
                block
                class="mt-3"
                :icon="canSend ? 'lucide:send' : 'lucide:copy'"
                @click="send"
              >
                {{ canSend ? "Send" : "Copy" }} {{ code ? "link and code" : "link" }}
              </AppButton>
              <div v-if="copyBlocked" class="mt-3">
                <label :for="`${uid}-link`" class="block text-sm text-sand-700">
                  Your browser blocked copying. Copy the link here:
                </label>
                <input
                  :id="`${uid}-link`"
                  type="text"
                  readonly
                  :value="url"
                  class="mt-1 min-h-11 w-full rounded-lg border border-sand-200 bg-white px-3 text-base text-sand-900 input-focus"
                  @focus="($event.target as HTMLInputElement).select()"
                />
              </div>
            </div>

            <fieldset class="mt-4" :disabled="saving">
              <legend class="text-sm font-medium text-sand-900">Who can open it</legend>
              <div class="mt-2 space-y-2">
                <label :class="[choiceClass, chosen(needsCode)]">
                  <input
                    v-model="needsCode"
                    type="radio"
                    :name="`${uid}-who`"
                    :value="true"
                    class="mt-0.5 h-4 w-4 shrink-0 accent-terra-500"
                    @change="changeWho"
                  />
                  <span class="min-w-0">
                    <span class="block font-medium text-sand-900">People with the code</span>
                    <span class="block text-sand-600"
                      >They join with a name. No account needed.</span
                    >
                  </span>
                </label>
                <label :class="[choiceClass, chosen(!needsCode)]">
                  <input
                    v-model="needsCode"
                    type="radio"
                    :name="`${uid}-who`"
                    :value="false"
                    class="mt-0.5 h-4 w-4 shrink-0 accent-terra-500"
                    @change="changeWho"
                  />
                  <span class="min-w-0">
                    <span class="block font-medium text-sand-900">Anyone with the link</span>
                    <span class="block text-sand-600">
                      They see days and places only, and can copy the trip.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            <fieldset v-if="needsCode" class="mt-4" :disabled="saving">
              <legend class="text-sm font-medium text-sand-900">What guests can do</legend>
              <div class="mt-2 space-y-2">
                <label
                  v-for="option in LEVELS"
                  :key="option.value"
                  :class="[choiceClass, chosen(level === option.value)]"
                >
                  <input
                    v-model="level"
                    type="radio"
                    :name="`${uid}-level`"
                    :value="option.value"
                    class="mt-0.5 h-4 w-4 shrink-0 accent-terra-500"
                    @change="changeLevel"
                  />
                  <span class="min-w-0">
                    <span class="block font-medium text-sand-900">{{ option.label }}</span>
                    <span class="block text-sand-600">{{ option.detail }}</span>
                  </span>
                </label>
              </div>
            </fieldset>

            <template v-if="!live">
              <div class="mt-4">
                <label :for="`${uid}-expiry`" class="block text-sm font-medium text-sand-900">
                  How long it works
                </label>
                <select
                  :id="`${uid}-expiry`"
                  v-model="expiry"
                  class="mt-2 min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base text-sand-900 sm:text-sm input-focus"
                >
                  <option value="30d">30 days</option>
                  <option value="never">Until I stop sharing</option>
                </select>
              </div>
              <AppButton
                look="primary"
                block
                class="mt-5"
                :loading="saving"
                loading-text="Creating…"
                @click="create"
              >
                Create link
              </AppButton>
            </template>
            <div v-else class="mt-4 border-t border-sand-100 pt-3">
              <p class="text-sm text-sand-700">
                {{
                  share.expiresAt
                    ? `Link expires ${dayjs(share.expiresAt).format("MMM D, YYYY")}.`
                    : "The link works until you stop sharing."
                }}
              </p>
              <div class="mt-1 flex flex-wrap justify-between gap-x-2">
                <AppButton look="quiet" class="-ml-2" :disabled="saving" @click="changeExpiry">
                  {{ share.expiresAt ? "Never expire" : "Expire in 30 days" }}
                </AppButton>
                <AppButton look="quiet-danger" icon="lucide:link-2-off" @click="stop">
                  Stop sharing
                </AppButton>
              </div>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
