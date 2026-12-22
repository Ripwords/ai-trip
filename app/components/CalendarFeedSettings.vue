<script setup lang="ts">
import type { CalendarFeedStatus } from "../../shared/utils/calendar-feed"

const { data: feed, error, refresh } = await useFetch<CalendarFeedStatus>("/api/user/calendar-feed")
const { confirm } = useConfirm()
const toast = useToast()
useKeepLastLoaded(feed, error, () =>
  toast.error("Couldn't refresh your calendar link. Showing the last loaded one."),
)
const busy = ref(false)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(copiedTimer))

const url = computed(() => (feed.value?.enabled ? feed.value.url : ""))
const webcalUrl = computed(() => url.value.replace(/^https?:/, "webcal:"))
const googleUrl = computed(
  () => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl.value)}`,
)

async function run(method: "POST" | "DELETE", failure: string) {
  busy.value = true
  copied.value = false
  try {
    feed.value = await $fetch<CalendarFeedStatus>("/api/user/calendar-feed", { method })
  } catch (e: unknown) {
    console.error("Calendar feed change failed:", e)
    toast.error(failure)
    await refresh()
  } finally {
    busy.value = false
  }
}

function turnOn() {
  return run("POST", "Couldn't turn on the calendar feed. Please try again.")
}

async function reset() {
  const ok = await confirm({
    title: "Reset your calendar link?",
    message:
      "The current link stops working straight away. Calendars subscribed to it stop updating until you add the new one.",
    confirmText: "Reset link",
    destructive: true,
  })
  if (ok) await run("POST", "Couldn't reset the link. Please try again.")
}

async function turnOff() {
  const ok = await confirm({
    title: "Turn off your calendar feed?",
    message: "The link stops working, and subscribed calendars stop receiving updates.",
    confirmText: "Turn off feed",
    destructive: true,
  })
  if (ok) await run("DELETE", "Couldn't turn off the calendar feed. Please try again.")
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    toast.success("Calendar link copied")
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 2000)
  } catch (e: unknown) {
    console.error("Failed to copy calendar link:", e)
    toast.error("Couldn't copy the link. Select it and copy it by hand.")
  }
}
</script>

<template>
  <div>
    <p class="mt-1 text-sm text-sand-600">
      Your flights, hotel stays and bookings in Google, Apple or Outlook calendar. It updates as
      your plans change.
    </p>

    <div
      v-if="!feed"
      role="alert"
      class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-sand-700"
    >
      <p class="min-w-0">Couldn't load your calendar link.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <AppButton
      v-else-if="!feed.enabled"
      icon="lucide:calendar-plus"
      :loading="busy"
      loading-text="Turning on…"
      class="mt-4"
      @click="turnOn"
    >
      Turn on calendar feed
    </AppButton>

    <div v-else class="mt-4 space-y-3">
      <div class="flex gap-2">
        <input
          :value="url"
          readonly
          aria-label="Calendar subscription link"
          class="min-h-11 min-w-0 flex-1 rounded-lg border border-sand-200 bg-white px-3 text-sm text-sand-700 input-focus"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <AppButton
          :icon="copied ? 'lucide:check' : 'lucide:copy'"
          class="shrink-0"
          aria-label="Copy calendar link"
          @click="copy"
        >
          {{ copied ? "Copied" : "Copy" }}
        </AppButton>
      </div>
      <p class="text-sm text-sand-600">
        Keep this link private: anyone who has it can see your travel plans.
      </p>
      <div class="flex flex-wrap gap-2">
        <AppButton :href="googleUrl" target="_blank" rel="noopener" icon="lucide:calendar-plus">
          Add to Google Calendar
        </AppButton>
        <AppButton :href="webcalUrl" icon="lucide:calendar">Apple or Outlook</AppButton>
      </div>
      <div class="flex flex-wrap border-t border-sand-200 pt-3">
        <AppButton look="quiet" class="-ml-4" :disabled="busy" @click="reset">Reset link</AppButton>
        <AppButton look="quiet-danger" :disabled="busy" @click="turnOff">Turn off</AppButton>
      </div>
    </div>
  </div>
</template>
