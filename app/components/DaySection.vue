<script setup lang="ts">
import { VueDraggable } from "vue-draggable-plus"
import type { TripActivity as Activity } from "~/types/trip"
import type { Vote, VoteState } from "~/utils/activity-votes"
import type { ReviewFinding } from "~/types/review"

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
  /** Every day of the trip, so a stop can move to another one. */
  days?: { id: string; date: string }[]
  findings?: ReviewFinding[]
  hiddenFindings?: ReadonlySet<string>
  canSuggestFix?: boolean
}>()

function problemAt(stopId: string) {
  const problem = findingForStop(props.findings ?? [], stopId, props.hiddenFindings ?? new Set())
  return problem ? { problem, line: stopLine(problem, props.day.date) } : null
}

const otherDays = computed(() => props.days?.filter((d) => d.id !== props.day.id) ?? [])

const emit = defineEmits<{
  editActivity: [activity: Activity]
  editActivityTime: [activity: Activity]
  suggestFix: [finding: ReviewFinding]
  hideFinding: [finding: ReviewFinding, activityId: string]
  moveActivity: [activity: Activity, toDayId: string]
  shiftActivity: [activity: Activity, toIndex: number]
  pinActivity: [activity: Activity]
  deleteActivity: [activity: Activity]
  clickActivity: [activity: Activity]
  addActivity: [dayId: string]
  reordered: [dayId: string, timesOutOfOrder: boolean]
  updateNotes: [dayId: string, notes: string | null]
  toggleParticipant: [activityId: string, userId: string]
}>()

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
</script>

<template>
  <div>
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
            v-if="
              overlapsPrevious(localActivities, index, travelSegments) &&
              !saysOverlap(findings ?? [], activity.id)
            "
            class="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            <Icon name="lucide:alert-triangle" class="h-3.5 w-3.5 shrink-0" />
            <span>Starts before the stop above has finished, travel included</span>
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
              :other-days="otherDays"
              :is-first="index === 0"
              :is-last="index === localActivities.length - 1"
              :finding="problemAt(activity.id)"
              :can-suggest-fix="canSuggestFix"
              @suggest-fix="emit('suggestFix', $event)"
              @hide-finding="emit('hideFinding', $event, activity.id)"
              @vote="handleVote"
              @edit-time="emit('editActivityTime', $event)"
              @move="(stop, toDayId) => emit('moveActivity', stop, toDayId)"
              @shift="(stop, by) => emit('shiftActivity', stop, index + by)"
              @show-comments="toggleComments"
              @edit="emit('editActivity', $event)"
              @pin="emit('pinActivity', $event)"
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
            v-if="
              index < localActivities.length - 1 &&
              !isDragging &&
              activity.lat != null &&
              localActivities[index + 1]?.lat != null
            "
            :duration-text="getSegmentForActivity(activity.id)?.durationText ?? null"
            :distance-text="getSegmentForActivity(activity.id)?.distanceText ?? null"
            :mode="getSegmentForActivity(activity.id)?.mode ?? travelMode ?? null"
            :preferred-mode="travelMode ?? null"
            :maps-url="getPairMapsUrl(activity, localActivities[index + 1])"
          />
        </div>
      </VueDraggable>
    </div>

    <slot v-else name="empty">
      <div class="flex flex-col items-center gap-3 rounded-2xl border border-sand-200 px-4 py-8">
        <p class="text-center text-sm text-sand-700">
          Nothing planned for {{ dayLabel(day.date) }}
        </p>
        <button
          v-if="!readonly"
          type="button"
          class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cta px-5 text-sm font-medium text-white transition hover:bg-cta-hover focus-ring"
          @click="emit('addActivity', day.id)"
        >
          <Icon name="lucide:plus" class="h-4 w-4" />
          Add a place
        </button>
      </div>
    </slot>

    <DayNotes
      class="mt-4"
      :notes="day.notes"
      :readonly="readonly"
      @save="emit('updateNotes', day.id, $event)"
    />
  </div>
</template>
