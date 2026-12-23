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
        <li v-for="day in strip" :key="day.id">
          <span
            v-if="day.month"
            aria-hidden="true"
            class="mb-1 hidden text-center text-sm leading-tight text-sand-600 sm:block"
            >{{ day.month }}</span
          >
          <button
            type="button"
            class="flex h-15 min-w-13 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 transition focus-ring sm:w-13 sm:px-0"
            :class="
              day.id === activeDayId
                ? 'border-terra-400 bg-terra-50 text-terra-700'
                : [
                    'text-sand-700 hover:bg-sand-100',
                    day.isToday ? 'border-sand-400' : 'border-transparent',
                  ]
            "
            :aria-label="day.label"
            :aria-current="day.id === activeDayId ? 'true' : undefined"
            @click="emit('select', day.id)"
          >
            <span class="text-sm leading-tight">{{ day.weekday }}</span>
            <span class="font-display text-base leading-none whitespace-nowrap tabular-nums">
              {{ day.number }}
              <span
                v-if="day.month"
                aria-hidden="true"
                class="text-sm font-normal leading-none sm:hidden"
              >
                {{ day.month }}
              </span>
            </span>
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
      </ol>
    </div>
  </nav>
</template>
