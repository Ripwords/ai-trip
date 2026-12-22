import { watch, type Ref } from "vue"

/**
 * Nuxt clears a fetch's data when a refresh fails, so one dropped request would
 * replace the page with "not found". This puts the last loaded data back, unless
 * the server said it is gone (404) or no longer allowed (403).
 */
export function useKeepLastLoaded<T>(
  data: Ref<T | undefined>,
  error: Readonly<Ref<{ statusCode?: number } | undefined>>,
  onKept: () => void,
) {
  watch(
    data,
    (now, before) => {
      if (now !== undefined || before === undefined || !error.value) return
      if (error.value.statusCode === 403 || error.value.statusCode === 404) return
      data.value = before
      onKept()
    },
    // Before the next render, so the page is never torn down.
    { flush: "sync" },
  )
}
