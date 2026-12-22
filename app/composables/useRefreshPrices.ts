import { ref } from "vue"

/** Asks Google for a price on every stop that has a place but no cost yet. */
export function useRefreshPrices(tripId: () => string | undefined, onDone: () => void) {
  const toast = useToast()
  const refreshing = ref(false)

  async function refreshPrices() {
    const id = tripId()
    if (!id || refreshing.value) return
    refreshing.value = true
    try {
      const { updated, candidates } = await $fetch<{ updated: number; candidates: number }>(
        `/api/trips/${id}/refresh-cost-estimates`,
        { method: "POST" },
      )
      if (updated > 0) toast.success(`Updated ${updated} of ${candidates} from Google Maps.`)
      else if (candidates === 0) toast.info("Nothing to refresh, costs are already set.")
      else toast.info("Google doesn't have price data for any of these places.")
      onDone()
    } catch (e: unknown) {
      console.error("Failed to refresh cost estimates:", e)
      toast.error("Couldn't refresh the prices. Please try again.")
    } finally {
      refreshing.value = false
    }
  }

  return { refreshing, refreshPrices }
}
