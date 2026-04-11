<script setup lang="ts">
import { IonInfiniteScroll, IonInfiniteScrollContent } from "@ionic/vue"

interface LogEntry {
  id: string
  action: string
  description: string
  createdAt: string
  user: { id: string; name: string; image: string | null }
}

interface LogResponse {
  logs: LogEntry[]
  total: number
  page: number
  limit: number
  totalPages: number
}

const props = defineProps<{
  tripId: string
}>()

const allLogs = ref<LogEntry[]>([])
const page = ref(1)
const limit = 10
const hasMore = ref(true)

const { data, refresh } = await useFetch<LogResponse>(
  () => `/api/trips/${props.tripId}/logs?page=${page.value}&limit=${limit}`,
)

// Initialize with first page
watch(
  data,
  (newData) => {
    if (!newData) return
    if (page.value === 1) {
      allLogs.value = newData.logs
    } else {
      allLogs.value.push(...newData.logs)
    }
    hasMore.value = page.value < newData.totalPages
  },
  { immediate: true },
)

async function loadMore(ev: CustomEvent) {
  if (!hasMore.value) return
  page.value++
  await refresh()
  ;(ev.target as HTMLIonInfiniteScrollElement).complete()
}

defineExpose({
  refresh: async () => {
    page.value = 1
    allLogs.value = []
    hasMore.value = true
    await refresh()
  },
})

const dayjs = useDayjs()

function formatTime(date: string): string {
  return dayjs(date).format("MMM D, h:mm A")
}

const actionIcons: Record<string, string> = {
  ai_prompt: "lucide:sparkles",
  activity_added: "lucide:plus-circle",
  activity_removed: "lucide:minus-circle",
  expense_added: "lucide:wallet",
  member_invited: "lucide:user-plus",
  member_removed: "lucide:user-minus",
  member_joined: "lucide:user-check",
  trip_updated: "lucide:edit",
}
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-6">
    <div class="flex items-center justify-between">
      <h3 class="text-sm font-semibold text-sand-900">Activity Log</h3>
      <span v-if="allLogs.length > 0" class="text-xs text-sand-400"
        >{{ allLogs.length }} events</span
      >
    </div>

    <div v-if="allLogs.length" class="mt-4 space-y-3">
      <div v-for="log in allLogs" :key="log.id" class="flex items-start gap-3">
        <img
          v-if="log.user.image"
          :src="log.user.image"
          :alt="log.user.name"
          class="mt-0.5 h-6 w-6 rounded-full object-cover"
          referrerpolicy="no-referrer"
        />
        <div
          v-else
          class="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-sand-100 text-xs font-semibold text-sand-600"
        >
          {{ log.user.name?.charAt(0)?.toUpperCase() || "?" }}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <Icon
              :name="actionIcons[log.action] || 'lucide:activity'"
              class="h-3.5 w-3.5 shrink-0 text-sand-400"
            />
            <span class="text-sm text-sand-800">
              <span class="font-medium">{{ log.user.name }}</span>
              {{ log.description }}
            </span>
          </div>
          <p class="mt-0.5 text-xs text-sand-400">{{ formatTime(log.createdAt) }}</p>
        </div>
      </div>
    </div>

    <p v-else class="mt-4 text-center text-xs text-sand-400">No activity yet</p>

    <ClientOnly>
      <ion-infinite-scroll :disabled="!hasMore" @ion-infinite="loadMore">
        <ion-infinite-scroll-content loading-text="Loading more..." />
      </ion-infinite-scroll>
    </ClientOnly>
  </div>
</template>
