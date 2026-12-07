<script setup lang="ts">
import type { CalendarFeedStatus } from "../../shared/utils/calendar-feed"

const { data: feed, refresh } = await useFetch<CalendarFeedStatus>("/api/user/calendar-feed")
const { confirm } = useConfirm()
const toast = useToast()
const busy = ref(false)
const copied = ref(false)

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
    title: "Reset calendar link",
    message:
      "The current link stops working straight away. Calendars subscribed to it stop updating until you add the new one.",
    confirmText: "Reset link",
    destructive: true,
  })
  if (ok) await run("POST", "Couldn't reset the link. Please try again.")
}

async function turnOff() {
  const ok = await confirm({
    title: "Turn off calendar feed",
    message: "The link stops working, and subscribed calendars stop receiving updates.",
    confirmText: "Turn off",
    destructive: true,
  })
  if (ok) await run("DELETE", "Couldn't turn off the calendar feed. Please try again.")
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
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

    <button
      v-if="!feed?.enabled"
      type="button"
      :disabled="busy"
      class="mt-4 min-h-11 rounded-xl bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring disabled:opacity-50"
      @click="turnOn"
    >
      Turn on calendar feed
    </button>

    <div v-else class="mt-4 space-y-3">
      <div class="flex gap-2">
        <input
          :value="url"
          readonly
          aria-label="Calendar subscription link"
          class="min-h-11 min-w-0 flex-1 rounded-lg border border-sand-200 bg-white px-3 text-sm text-sand-700 input-focus"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <button
          type="button"
          class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-sand-200 px-3 text-sm font-medium text-sand-700 transition hover:border-sand-300 focus-ring"
          @click="copy"
        >
          <Icon :name="copied ? 'lucide:check' : 'lucide:copy'" class="h-4 w-4" />
          {{ copied ? "Copied" : "Copy" }}
        </button>
      </div>
      <p class="text-sm text-sand-600">
        Keep this link private: anyone who has it can see your travel plans.
      </p>
      <div class="flex flex-wrap gap-2">
        <a
          :href="googleUrl"
          target="_blank"
          rel="noopener"
          class="flex min-h-11 items-center gap-1.5 rounded-lg bg-cta px-3 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
        >
          <Icon name="lucide:calendar-plus" class="h-4 w-4" />
          Add to Google Calendar
        </a>
        <a
          :href="webcalUrl"
          class="flex min-h-11 items-center gap-1.5 rounded-lg border border-sand-200 px-3 text-sm font-medium text-sand-700 transition hover:border-sand-300 focus-ring"
        >
          <Icon name="lucide:calendar" class="h-4 w-4" />
          Apple or Outlook
        </a>
      </div>
      <div class="flex flex-wrap gap-4 border-t border-sand-200 pt-3">
        <button
          type="button"
          :disabled="busy"
          class="min-h-11 text-sm font-medium text-sand-600 underline-offset-2 hover:underline disabled:opacity-50"
          @click="reset"
        >
          Reset link
        </button>
        <button
          type="button"
          :disabled="busy"
          class="min-h-11 text-sm font-medium text-red-600 underline-offset-2 hover:underline disabled:opacity-50"
          @click="turnOff"
        >
          Turn off
        </button>
      </div>
    </div>
  </div>
</template>
