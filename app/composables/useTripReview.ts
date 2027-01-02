import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from "vue"
import type { ReviewFinding } from "~/types/review"
import { isOutOfCredits } from "../utils/rate-limit"
import { useHeldDelete } from "./useHeldDelete"

interface ReviewResponse {
  judgment?: { ran: boolean }
  findings: Record<ReviewFinding["severity"], ReviewFinding[]>
}

/**
 * The trip's problems, for the stops and the Review tab alike. The free check
 * follows every change to the plan. The deeper look costs a credit, so it only
 * runs when asked for.
 */
export function useTripReview(
  tripId: string,
  plan: () => string,
  options: { delayMs?: number; enabled?: () => boolean } = {},
) {
  const findings = shallowRef<ReviewFinding[]>([])
  const checked = ref(false)
  const checking = ref(false)
  const checkFailed = ref(false)
  const deeper = shallowRef<ReviewFinding[] | null>(null)
  const deeperPlan = ref("")
  const deeperLoading = ref(false)
  const deeperError = ref("")
  let latest = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  async function fetchReview(judgment: boolean) {
    const review = await $fetch<ReviewResponse>(`/api/trips/${tripId}/review`, {
      method: "POST",
      body: { scope: "trip", judgment },
    })
    const { critical, warning, suggestion } = review.findings
    return { ran: review.judgment?.ran, all: [...critical, ...warning, ...suggestion] }
  }

  async function check() {
    if (options.enabled?.() === false) return
    const mine = ++latest
    checking.value = true
    try {
      const { all } = await fetchReview(false)
      if (mine !== latest) return
      findings.value = all
      checked.value = true
      checkFailed.value = false
    } catch (e: unknown) {
      if (mine !== latest) return
      console.error("Couldn't check the trip:", e)
      checkFailed.value = true
    } finally {
      if (mine === latest) checking.value = false
    }
  }

  async function askDeeper() {
    if (deeperLoading.value) return
    deeperLoading.value = true
    deeperError.value = ""
    const asked = plan()
    try {
      // A stop deleted a moment ago shouldn't be part of a paid answer.
      await useHeldDelete().flush()
      const { ran, all } = await fetchReview(true)
      if (!ran) {
        deeperError.value = "That didn't work, and no credit was used. Try again."
        return
      }
      const free = new Set(findings.value.map((f) => f.id))
      deeper.value = all.filter((f) => !free.has(f.id))
      deeperPlan.value = asked
    } catch (e: unknown) {
      console.error("Couldn't look deeper:", e)
      deeperError.value = isOutOfCredits(e)
        ? "You're out of AI credits until next month."
        : "That didn't work. Try again in a moment."
    } finally {
      deeperLoading.value = false
    }
  }

  watch(plan, () => {
    clearTimeout(timer)
    timer = setTimeout(() => void check(), options.delayMs ?? 1000)
  })

  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))

  return {
    findings,
    checked,
    checking,
    checkFailed,
    check,
    deeper,
    deeperIsOld: computed(() => deeper.value !== null && deeperPlan.value !== plan()),
    deeperLoading,
    deeperError,
    askDeeper,
  }
}
