import { getCurrentInstance, onMounted, onUnmounted } from "vue"

/** Runs each minute while mounted, and at once when a sleeping tab or phone comes back. */
export function useEveryMinute(run: () => void) {
  if (!getCurrentInstance()) return
  let timer: ReturnType<typeof setInterval> | undefined
  const onVisible = () => {
    if (document.visibilityState === "visible") run()
  }
  onMounted(() => {
    timer = setInterval(run, 60_000)
    document.addEventListener("visibilitychange", onVisible)
  })
  onUnmounted(() => {
    clearInterval(timer)
    document.removeEventListener("visibilitychange", onVisible)
  })
}
