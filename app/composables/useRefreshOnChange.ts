import { getCurrentScope, onScopeDispose, watch } from "vue"

/**
 * Loads something again shortly after what it depends on changes, once for a burst
 * of changes. The first key counts as the starting point, not as a change.
 */
export function useRefreshOnChange(
  key: () => string | null | undefined,
  refresh: () => unknown,
  delayMs = 1000,
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(key, (now, before) => {
    if (!now || !before) return
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(), delayMs)
  })
  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))
}
