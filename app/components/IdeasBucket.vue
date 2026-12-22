<script setup lang="ts">
interface Day {
  id: string
  date: string
}

const props = defineProps<{
  tripId: string
  ideas: SavedIdea[]
  days: Day[]
  /** The day on screen: ideas go there unless another is picked. */
  activeDayId: string
}>()

const emit = defineEmits<{
  refresh: []
}>()

const toast = useToast()
const listId = useId()
const open = ref(false)
const busyId = ref<string | null>(null)

const dayName = (dayId: string) => dayLabel(props.days.find((d) => d.id === dayId)?.date ?? "")

const saveAgain = (idea: SavedIdea) =>
  $fetch(`/api/trips/${props.tripId}/ideas`, { method: "POST", body: ideaBody(idea) })

function addProblem(e: unknown): string {
  const status = (e as { statusCode?: number } | null)?.statusCode
  if (status === 400) return "That day already has 30 stops, which is the most a day can hold."
  if (status === 404 || status === 409) return "Someone else just moved or deleted it."
  return "It's still in your saved places. Please try again."
}

async function handlePromote(idea: SavedIdea, itineraryDayId: string) {
  if (busyId.value) return
  busyId.value = idea.id
  try {
    const stop = await $fetch<{ id: string }>(
      `/api/trips/${props.tripId}/ideas/${idea.id}/promote`,
      { method: "POST", body: { itineraryDayId } },
    )
    toast.withAction(`Added ${idea.name} to ${dayName(itineraryDayId)}.`, {
      label: "Undo",
      onClick: () => undoPromote(idea, stop.id),
    })
  } catch (e: unknown) {
    toast.error(`Could not add ${idea.name}. ${addProblem(e)}`)
  } finally {
    busyId.value = null
  }
  emit("refresh")
}

async function undoPromote(idea: SavedIdea, activityId: string) {
  try {
    // Saved first: if the second step fails the place is listed twice, not lost.
    await saveAgain(idea)
    await $fetch(`/api/trips/${props.tripId}/activities/${activityId}`, { method: "DELETE" })
    toast.success(`${idea.name} is back in your saved places.`)
  } catch (e: unknown) {
    console.error("Failed to undo adding a saved place:", e)
    toast.error(`Could not undo that. Check the day and your saved places for ${idea.name}.`)
  }
  emit("refresh")
}

async function handleDelete(idea: SavedIdea) {
  if (busyId.value) return
  busyId.value = idea.id
  try {
    await $fetch(`/api/trips/${props.tripId}/ideas/${idea.id}`, { method: "DELETE" })
    toast.withAction(`Deleted ${idea.name}.`, {
      label: "Undo",
      onClick: () => undoDelete(idea),
    })
  } catch (e: unknown) {
    console.error("Failed to delete saved place:", e)
    toast.error(`Could not delete ${idea.name}. Please try again.`)
  } finally {
    busyId.value = null
  }
  emit("refresh")
}

async function undoDelete(idea: SavedIdea) {
  try {
    await saveAgain(idea)
    toast.success(`${idea.name} is back in your saved places.`)
  } catch (e: unknown) {
    console.error("Failed to restore saved place:", e)
    toast.error(`Could not bring ${idea.name} back. Please add it again from Add a place.`)
  }
  emit("refresh")
}
</script>

<template>
  <section v-if="ideas.length" class="rounded-xl border border-sand-200 bg-white">
    <button
      type="button"
      class="focus-ring flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-sand-800 hover:bg-sand-50"
      :aria-expanded="open"
      :aria-controls="listId"
      @click="open = !open"
    >
      <Icon name="lucide:bookmark" class="h-4 w-4 shrink-0 text-sand-500" />
      <span class="min-w-0 flex-1">Saved for later ({{ ideas.length }})</span>
      <Icon
        name="lucide:chevron-down"
        class="h-4 w-4 shrink-0 text-sand-500 transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </button>
    <ul v-show="open" :id="listId" class="divide-y divide-sand-200 border-t border-sand-200">
      <IdeaCard
        v-for="idea in ideas"
        :key="idea.id"
        :idea="idea"
        :days="days"
        :active-day-id="activeDayId"
        :busy="busyId === idea.id"
        @delete="handleDelete(idea)"
        @promote="handlePromote(idea, $event)"
      />
    </ul>
  </section>
</template>
