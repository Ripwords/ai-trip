import { computed, type Ref } from "vue"

interface DayBase {
  id: string
  activities: { id: string }[]
}

/**
 * The trip as the traveler sees it: a stop they just deleted is gone, even while
 * its delete is still held for Undo and even if a refresh returns it.
 *
 * While a delete is held, `trip` is a filtered copy, so writing into its days
 * would be lost. Change the trip through `editTrip` and a day through `editDay`.
 */
export function useVisibleTrip<Trip extends { days: DayBase[] }>(
  loadedTrip: Ref<Trip | undefined>,
  heldIds: Readonly<Ref<ReadonlySet<string>>>,
) {
  const trip = computed({
    get() {
      const loaded = loadedTrip.value
      if (!loaded?.days.some((d) => d.activities.some((a) => heldIds.value.has(a.id)))) {
        return loaded
      }
      return {
        ...loaded,
        days: loaded.days.map((d) => ({
          ...d,
          activities: d.activities.filter((a) => !heldIds.value.has(a.id)),
        })),
      }
    },
    set(value) {
      loadedTrip.value = value
    },
  })

  function editTrip(changes: Partial<Trip>) {
    if (loadedTrip.value) loadedTrip.value = { ...loadedTrip.value, ...changes }
  }

  function editDay(
    dayId: string,
    edit: (day: Trip["days"][number]) => Partial<Trip["days"][number]>,
  ) {
    const loaded = loadedTrip.value
    if (!loaded) return
    loadedTrip.value = {
      ...loaded,
      days: loaded.days.map((d) => (d.id === dayId ? { ...d, ...edit(d) } : d)),
    }
  }

  return { trip, editTrip, editDay }
}
