import { computed, ref, type Ref } from "vue"
import type { ReviewFinding } from "~/types/review"
import { daySignature, findingKey, stillHidden } from "../utils/stop-findings"

type Days = Parameters<typeof stillHidden>[1]

/** Problems hidden on this device. Each comes back once its day changes. */
export function useHiddenFindings(tripId: string, days: Readonly<Ref<Days>>) {
  const storageKey = `plantrip:hidden-findings:${tripId}`
  const stored = ref<Record<string, string>>({})
  const hidden = computed(() => stillHidden(stored.value, days.value))

  function load() {
    try {
      stored.value = JSON.parse(localStorage.getItem(storageKey) ?? "{}")
    } catch {
      stored.value = {}
    }
  }

  function hide(finding: Pick<ReviewFinding, "code" | "dayId">, stopId: string) {
    const day = days.value.find((d) => d.id === finding.dayId)
    if (!day) return
    const current = Object.entries(stored.value).filter(([key]) => hidden.value.has(key))
    stored.value = {
      ...Object.fromEntries(current),
      [findingKey(finding, stopId)]: daySignature(day),
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(stored.value))
    } catch {
      // Private or full storage: hidden until the page is closed.
    }
  }

  return { hidden, load, hide }
}
