<script setup lang="ts">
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

const page = ref(1)
const limit = 5

const toast = useToast()

const { data, error, refresh } = await useFetch<LogResponse>(
  () => `/api/trips/${props.tripId}/logs?page=${page.value}&limit=${limit}`,
)
useKeepLastLoaded(data, error, () => toast.error("Couldn't load that page. Please try again."))

const logs = computed(() => data.value?.logs ?? [])
const totalPages = computed(() => data.value?.totalPages ?? 1)
const total = computed(() => data.value?.total ?? 0)

function goToPage(p: number) {
  if (p < 1 || p > totalPages.value) return
  page.value = p
}

defineExpose({ refresh })

const dayjs = useDayjs()

function formatTime(date: string): string {
  return dayjs(date).format("MMM D, h:mm A")
}

const actionIcons: Record<string, string> = {
  ai_prompt: "lucide:sparkles",
  activity_added: "lucide:plus-circle",
  activity_removed: "lucide:minus-circle",
  activity_moved: "lucide:calendar-days",
  expense_added: "lucide:wallet",
  member_invited: "lucide:user-plus",
  member_removed: "lucide:user-minus",
  member_joined: "lucide:user-check",
  trip_updated: "lucide:edit",
}
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
    <div class="flex items-center justify-between">
      <h3 class="text-base font-semibold text-sand-900">Activity log</h3>
      <span v-if="total > 0" class="text-sm text-sand-600"
        >{{ total }} {{ total === 1 ? "change" : "changes" }}</span
      >
    </div>

    <div v-if="logs.length" class="mt-4 space-y-3">
      <div v-for="log in logs" :key="log.id" class="flex items-start gap-3">
        <img
          v-if="log.user.image"
          :src="log.user.image"
          :alt="log.user.name"
          class="mt-0.5 h-7 w-7 rounded-full object-cover"
          referrerpolicy="no-referrer"
        />
        <div
          v-else
          class="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-sand-200 text-sm font-semibold text-sand-600"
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
          <p class="mt-0.5 text-sm text-sand-600">{{ formatTime(log.createdAt) }}</p>
        </div>
      </div>
    </div>

    <div v-else-if="error" role="alert" class="mt-3 space-y-3">
      <p class="text-sm text-sand-700">Couldn't load the activity log.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <p v-else class="mt-1 text-sm text-sand-600">
      Nothing yet. Changes anyone makes to the trip show up here.
    </p>

    <div
      v-if="totalPages > 1"
      class="mt-4 flex items-center justify-between gap-2 border-t border-sand-100 pt-3"
    >
      <AppButton
        look="quiet"
        icon="lucide:chevron-left"
        label="Previous page"
        :disabled="page <= 1"
        @click="goToPage(page - 1)"
      />
      <p aria-live="polite" class="text-sm text-sand-600">Page {{ page }} of {{ totalPages }}</p>
      <AppButton
        look="quiet"
        icon="lucide:chevron-right"
        label="Next page"
        :disabled="page >= totalPages"
        @click="goToPage(page + 1)"
      />
    </div>
  </div>
</template>
