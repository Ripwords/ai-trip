<script setup lang="ts">
const props = defineProps<{
  days: { id: string; date: string; activities: readonly unknown[] }[]
  activeDayId: string | null
  /** The viewer's own calendar day, `YYYY-MM-DD`. */
  today: string
  /** Days with a draft still to keep or discard. */
  draftDayIds?: ReadonlySet<string>
}>()
const emit = defineEmits<{ select: [dayId: string] }>()

const strip = computed(() => stripDays(props.days, props.today, props.draftDayIds))

const scroller = ref<HTMLElement | null>(null)

function showActiveDay(behavior: ScrollBehavior) {
  const box = scroller.value
  const day = box?.querySelector<HTMLElement>('[aria-current="true"]')
  if (!box || !day) return
  box.scrollTo({ left: day.offsetLeft - (box.clientWidth - day.offsetWidth) / 2, behavior })
}

onMounted(() => showActiveDay("instant"))
watch(
  () => props.activeDayId,
  (_, previous) => showActiveDay(previous ? "smooth" : "instant"),
  { flush: "post" },
)
</script>

<template>
  <nav aria-label="Days" class="-mx-4 sm:mx-0">
    <div ref="scroller" class="relative overflow-x-auto px-4 py-1 scrollbar-hide sm:px-1">
      <ol class="flex w-max items-end gap-1">
        <template v-for="day in strip" :key="day.id">
          <li v-if="day.month" aria-hidden="true" class="self-center px-1.5 text-sm text-sand-600">
            {{ day.month }}
          </li>
          <li>
            <button
              type="button"
              class="flex h-15 w-13 flex-col items-center justify-center gap-0.5 rounded-xl transition focus-ring"
              :class="
                day.id === activeDayId
                  ? 'bg-cta text-white'
                  : [
                      'hover:bg-sand-100',
                      day.isToday
                        ? 'text-terra-700 ring-1 ring-inset ring-terra-300'
                        : 'text-sand-700',
                    ]
              "
              :aria-label="day.label"
              :aria-current="day.id === activeDayId ? 'true' : undefined"
              @click="emit('select', day.id)"
            >
              <span class="text-sm leading-tight">{{ day.weekday }}</span>
              <span class="font-display text-base leading-none tabular-nums">{{ day.number }}</span>
              <span
                class="rounded-full"
                :class="[
                  day.hasDraft ? 'h-2 w-2 border-2 border-current' : 'h-1 w-1 bg-current',
                  { invisible: !day.hasStops && !day.hasDraft },
                ]"
                aria-hidden="true"
              />
            </button>
          </li>
        </template>
      </ol>
    </div>
  </nav>
</template>
