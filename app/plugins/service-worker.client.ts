const UPDATE_EVERY_MS = 60 * 60 * 1000

/** Runs the worker, and listens to it: where a tapped notification points, and whether requests get through. */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const offline = useOffline()

  // The phone can say "online" on a network that reaches nothing, so the worker's word counts too.
  let unreachable = false
  // A later network success refreshes storage, but the page still shows the older answer.
  let savedCopy = false
  const update = () => (offline.value = savedCopy || unreachable || !navigator.onLine)
  onNuxtReady(update)
  window.addEventListener("online", () => {
    unreachable = false
    update()
  })
  window.addEventListener("offline", update)

  async function open(path: string) {
    if (!(await closeAllLayers())) return
    const here = router.resolve(path).path === router.currentRoute.value.path
    await router.push(path)
    // Already on that page: what the notification was about still has to load.
    if (here) await refreshNuxtData()
  }

  if (!("serviceWorker" in navigator)) return
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const message = event.data
    if (typeof message !== "object" || message === null || !("type" in message)) return
    if (message.type === "open" && "path" in message && typeof message.path === "string") {
      void open(message.path)
    }
    if (message.type === "saved-copy") {
      savedCopy = true
      update()
    }
    if (message.type === "reachable" && "yes" in message) {
      unreachable = message.yes === false
      update()
    }
  })
  onNuxtReady(() => navigator.serviceWorker.controller?.postMessage({ type: "reachable?" }))

  if (import.meta.dev) return
  // A new worker takes over quietly. The page is never reloaded for it: someone may be typing.
  onNuxtReady(async () => {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js")
      setInterval(() => {
        if (navigator.onLine) registration.update().catch(() => {})
      }, UPDATE_EVERY_MS)
    } catch (error: unknown) {
      console.error("The service worker did not start:", error)
    }
  })
})
