const STALE_AFTER_MS = 30_000

/**
 * For a page kept alive between tabs: refreshes behind what is showing when the
 * person comes back to it, from another tab or from another app.
 */
export function useFreshOnReturn(refresh: () => void) {
  let showing = true
  let left = 0

  function leave() {
    left = Date.now()
  }
  function onVisibility() {
    if (!showing) return
    if (document.visibilityState === "hidden") leave()
    else if (Date.now() - left > STALE_AFTER_MS) refresh()
  }

  onMounted(() => document.addEventListener("visibilitychange", onVisibility))
  onUnmounted(() => document.removeEventListener("visibilitychange", onVisibility))
  onDeactivated(() => {
    showing = false
  })
  onActivated(() => {
    if (!showing) refresh()
    showing = true
  })
}
