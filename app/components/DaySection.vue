<script setup lang="ts">
import { VueDraggable } from "vue-draggable-plus"
import type { Vote, VoteState } from "~/utils/activity-votes"

interface Activity {
  id: string
  name: string
  type: string
  description: string | null
  lat: number | null
  lng: number | null
  address: string | null
  rating: string | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  costEstimate: string | null
  notes: string | null
  actualCost: string | null
  photos: string[] | null
  openingHours: string[] | null
  tags: string[] | null
  placeId: string | null
  sortOrder: number
}

interface TravelSegment {
  fromActivityId: string
  durationSeconds?: number | null
  durationText: string | null
  distanceText: string | null
  mode?: "driving" | "walking" | "transit" | "bicycling" | null
}

interface Day {
  id: string
  dayNumber: number
  date: string
  notes: string | null
  activities: Activity[]
}

interface Participant {
  userId: string
  name: string
  image: string | null
}

interface Member {
  userId: string
  user: { name: string; image: string | null }
}

const props = defineProps<{
  day: Day
  tripId: string
  currencyCode?: string
  highlightedActivityId?: string | null
  travelSegments?: TravelSegment[]
  travelMode?: "driving" | "walking" | "transit" | "bicycling"
  readonly?: boolean
  participantsMap?: Record<string, Participant[]>
  members?: Member[]
}>()

const emit = defineEmits<{
  editActivity: [activity: Activity]
  deleteActivity: [activity: Activity]
  clickActivity: [activity: Activity]
  addActivity: [dayId: string]
  reordered: [dayId: string, timesOutOfOrder: boolean]
  updateNotes: [dayId: string, notes: string | null]
  toggleParticipant: [activityId: string, userId: string]
}>()

// Day notes. The textarea edits a local draft; the prop is only the last saved
// value. A blur that changed nothing must not save, or a stale draft could
// write an old note back over a newer one.
const notesDraft = ref(props.day.notes ?? "")
watch(
  () => props.day.notes,
  (saved) => {
    notesDraft.value = saved ?? ""
  },
)

function saveNotes() {
  if (!noteChanged(props.day.notes, notesDraft.value)) return
  emit("updateNotes", props.day.id, normalizeNote(notesDraft.value))
}

const toast = useToast()

// ── Group feedback: votes and comments (group trips only) ────────────
const isCollaborative = computed(() => isCollaborativeTrip(props.members))

const activityIdsKey = computed(() => props.day.activities.map((a) => a.id).join(","))

// One request per activity on this day; the endpoint has no batch form. Not
// run during SSR, and not at all on a solo trip.
const { data: voteMap } = useLazyAsyncData(
  `activity-votes-${props.day.id}`,
  async () => {
    if (!isCollaborative.value) return {}
    const entries = await Promise.all(
      props.day.activities.map(async (a) => {
        try {
          const state = await $fetch<VoteState>(
            `/api/trips/${props.tripId}/activities/${a.id}/votes`,
          )
          return [a.id, state] as const
        } catch {
          return [a.id, NO_VOTES] as const
        }
      }),
    )
    return Object.fromEntries(entries) as Record<string, VoteState>
  },
  {
    server: false,
    default: () => ({}) as Record<string, VoteState>,
    watch: [activityIdsKey, isCollaborative],
  },
)

async function handleVote(activityId: string, vote: Vote) {
  const before = voteMap.value[activityId] ?? NO_VOTES
  try {
    const result = await $fetch<{ vote: Vote | null }>(
      `/api/trips/${props.tripId}/activities/${activityId}/vote`,
      { method: "POST", body: { vote } },
    )
    voteMap.value = { ...voteMap.value, [activityId]: applyVoteResult(before, result.vote) }
  } catch (e: unknown) {
    console.error("Failed to vote:", e)
    toast.error("Couldn't record your vote. Please try again.")
  }
}

const openCommentsId = ref<string | null>(null)
const commentCounts = ref<Record<string, number>>({})

function toggleComments(activityId: string) {
  openCommentsId.value = openCommentsId.value === activityId ? null : activityId
}

function setCommentCount(activityId: string, count: number) {
  commentCounts.value = { ...commentCounts.value, [activityId]: count }
}

// Drag and drop
const localActivities = ref([...props.day.activities])
const isDragging = ref(false)

watch(
  () => props.day.activities,
  (newActivities) => {
    // Don't clobber the local order mid-drag; otherwise keep the rendered list
    // (localActivities drives the <VueDraggable>) in sync with the source of truth.
    if (!isDragging.value) localActivities.value = [...newActivities]
  },
  { deep: true, immediate: true },
)

async function handleDragEnd() {
  isDragging.value = false
  const newOrder = localActivities.value.map((a) => a.id)

  // Check if order actually changed
  const oldOrder = props.day.activities.map((a) => a.id)
  if (JSON.stringify(newOrder) === JSON.stringify(oldOrder)) return

  try {
    await $fetch(`/api/trips/${props.tripId}/days/${props.day.id}/reorder`, {
      method: "PUT",
      body: { activityIds: newOrder },
    })
    emit("reordered", props.day.id, timesOutOfOrder(localActivities.value))
  } catch (e) {
    console.error("Failed to reorder:", e)
    // Revert on failure, and say so: a list that silently snaps back reads as
    // a drag that never registered.
    localActivities.value = [...props.day.activities]
    toast.error("Couldn't save the new order, so it was put back. Please try again.")
  }
}

function getSegmentForActivity(activityId: string): TravelSegment | undefined {
  return props.travelSegments?.find((s) => s.fromActivityId === activityId)
}

function getPairMapsUrl(from: Activity, to: Activity | undefined): string | null {
  if (!to || from.lat == null || from.lng == null || to.lat == null || to.lng == null) return null
  return getGoogleMapsDirectionsUrl([from, to], "transit")
}

/**
 * Returns true if this activity's time is earlier than the previous activity's
 * end time (start + duration), indicating an out-of-order schedule.
 */
function isOutOfOrder(index: number): boolean {
  if (index === 0) return false
  const prev = localActivities.value[index - 1]
  const curr = localActivities.value[index]
  if (!prev || !curr) return false
  if (!prev.suggestedTime || !curr.suggestedTime) return false

  const prevMinutes = timeToMinutes(prev.suggestedTime)
  const currMinutes = timeToMinutes(curr.suggestedTime)
  if (prevMinutes === null || currMinutes === null) return false

  // Compare current start vs previous start (+ duration if available)
  const segment = getSegmentForActivity(prev.id)
  const travelMinutes = segment?.durationSeconds ? Math.ceil(segment.durationSeconds / 60) : 0
  const prevEnd = prevMinutes + (prev.estimatedDurationMinutes ?? 0) + travelMinutes
  return currMinutes < prevEnd
}

function timeToMinutes(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  return parseInt(match[1]!) * 60 + parseInt(match[2]!)
}
</script>

<template>
  <div>
    <div v-if="!readonly" class="mb-3">
      <textarea
        v-model="notesDraft"
        placeholder="Day notes... (dietary needs, booking confirmations, reminders)"
        aria-label="Day notes"
        rows="2"
        class="block w-full resize-none rounded-lg border border-sand-200 bg-sand-50/50 px-3 py-2 text-sm text-sand-600 placeholder:text-sand-400 input-focus"
        @blur="saveNotes"
      />
    </div>
    <p v-else-if="day.notes" class="mb-3 text-sm text-sand-600 italic">
      {{ day.notes }}
    </p>

    <div v-if="day.activities.length" class="pl-3 sm:pl-5 border-l-2 border-sand-200">
      <VueDraggable
        v-model="localActivities"
        handle=".drag-handle"
        :disabled="readonly"
        ghost-class="opacity-30"
        drag-class="shadow-lg"
        :force-fallback="true"
        :scroll-sensitivity="200"
        :scroll-speed="15"
        :delay="200"
        :delay-on-touch-only="true"
        :touch-start-threshold="5"
        class="space-y-3"
        @start="isDragging = true"
        @end="handleDragEnd"
      >
        <div v-for="(activity, index) in localActivities" :key="activity.id">
          <!-- Time conflict warning -->
          <div
            v-if="isOutOfOrder(index)"
            class="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            <Icon name="lucide:alert-triangle" class="h-3.5 w-3.5 shrink-0" />
            <span>Schedule conflict: activities overlap in time</span>
          </div>

          <div :id="`activity-${activity.id}`">
            <ActivityCard
              :activity="activity"
              :index="index"
              :currency-code="currencyCode"
              :highlighted="activity.id === highlightedActivityId"
              :readonly="readonly"
              :participants="participantsMap?.[activity.id]"
              :members="members"
              :is-collaborative="isCollaborative"
              :votes="voteMap[activity.id]"
              :comment-count="commentCounts[activity.id]"
              :comments-open="openCommentsId === activity.id"
              @vote="handleVote"
              @show-comments="toggleComments"
              @edit="emit('editActivity', $event)"
              @delete="emit('deleteActivity', $event)"
              @click="emit('clickActivity', $event)"
              @toggle-participant="
                (activityId: string, userId: string) =>
                  emit('toggleParticipant', activityId, userId)
              "
            />
            <ActivityComments
              v-if="isCollaborative && openCommentsId === activity.id"
              :id="`activity-comments-${activity.id}`"
              :trip-id="tripId"
              :activity-id="activity.id"
              @count="setCommentCount"
            />
          </div>
          <TravelSegmentDivider
            v-if="index < localActivities.length - 1 && !isDragging"
            :duration-text="getSegmentForActivity(activity.id)?.durationText ?? null"
            :distance-text="getSegmentForActivity(activity.id)?.distanceText ?? null"
            :mode="getSegmentForActivity(activity.id)?.mode ?? travelMode ?? null"
            :preferred-mode="travelMode ?? null"
            :maps-url="getPairMapsUrl(activity, localActivities[index + 1])"
          />
        </div>
      </VueDraggable>

      <button
        v-if="!readonly"
        class="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sand-300 text-sm text-sand-600 transition hover:border-terra-400 hover:text-terra-500 focus-ring"
        @click="emit('addActivity', day.id)"
      >
        <Icon name="lucide:plus" class="h-3 w-3" />
        Add activity
      </button>
    </div>

    <div
      v-else
      class="rounded-xl border border-dashed border-sand-200 p-6 text-center text-sm text-sand-500"
    >
      No activities planned for this day
    </div>
  </div>
</template>
