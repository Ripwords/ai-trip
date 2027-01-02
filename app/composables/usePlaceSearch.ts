import { onScopeDispose, ref, watch } from "vue"

export interface PlaceResult {
  name: string
  placeId: string
  lat: number
  lng: number
  rating?: number
  formattedAddress?: string
  types?: string[]
}

export type PlaceSearchStatus = "idle" | "searching" | "done" | "failed"

// Min length 3 (was 2): two-char queries return very generic results
// and inflate Text Search call volume during fast typing.
const MIN_QUERY = 3
// Debounce 600ms (was 400ms): each keystroke that fires is a paid
// Text Search call, so we wait until the user actually pauses.
export const SEARCH_PAUSE_MS = 600

/** `near` ranks matches close to the trip first; places elsewhere are still found. */
export function usePlaceSearch(near?: () => { lat: number; lng: number } | null, tripId?: string) {
  const query = ref("")
  const results = ref<PlaceResult[]>([])
  const status = ref<PlaceSearchStatus>("idle")
  let pause: ReturnType<typeof setTimeout> | undefined
  let latest = 0

  async function search() {
    const text = query.value.trim()
    const mine = ++latest
    status.value = "searching"
    try {
      const found = await $fetch<PlaceResult[]>("/api/places/search", {
        query: { query: text, tripId, ...near?.() },
      })
      if (mine !== latest) return
      results.value = found
      status.value = "done"
    } catch {
      if (mine !== latest) return
      results.value = []
      status.value = "failed"
    }
  }

  watch(query, () => {
    clearTimeout(pause)
    latest++
    if (query.value.trim().length < MIN_QUERY) {
      results.value = []
      status.value = "idle"
      return
    }
    status.value = "searching"
    pause = setTimeout(search, SEARCH_PAUSE_MS)
  })
  onScopeDispose(() => clearTimeout(pause), true)

  return { query, results, status, retry: search }
}
