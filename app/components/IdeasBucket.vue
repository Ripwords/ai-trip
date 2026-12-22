<script setup lang="ts">
interface Idea {
  id: string
  name: string
  type: string | null
  address: string | null
  lat: number | null
  lng: number | null
  placeId: string | null
}

interface Day {
  id: string
  dayNumber: number
  date: string
}

const props = defineProps<{
  tripId: string
  ideas: Idea[]
  days: Day[]
}>()

const emit = defineEmits<{
  refresh: []
}>()

const toast = useToast()

async function handlePromote(payload: { ideaId: string; itineraryDayId: string }) {
  try {
    await $fetch(`/api/trips/${props.tripId}/ideas/${payload.ideaId}/promote`, {
      method: "POST",
      body: { itineraryDayId: payload.itineraryDayId },
    })
    emit("refresh")
  } catch (e: unknown) {
    console.error("Failed to promote idea:", e)
    toast.error("Couldn't move that idea to the day. Try again.")
  }
}

async function handleDelete(ideaId: string) {
  try {
    await $fetch(`/api/trips/${props.tripId}/ideas/${ideaId}`, {
      method: "DELETE",
    })
    emit("refresh")
  } catch (e: unknown) {
    console.error("Failed to delete idea:", e)
    toast.error("Couldn't delete that idea. Try again.")
  }
}
</script>

<template>
  <div v-if="ideas.length" class="space-y-2">
    <div class="flex items-center gap-1.5 px-1">
      <Icon name="lucide:lightbulb" class="h-3.5 w-3.5 text-amber-500" />
      <span class="text-xs font-medium text-sand-500">Saved ideas ({{ ideas.length }})</span>
    </div>
    <IdeaCard
      v-for="idea in ideas"
      :key="idea.id"
      :idea="idea"
      :days="days"
      @delete="handleDelete"
      @promote="handlePromote"
    />
  </div>
</template>
