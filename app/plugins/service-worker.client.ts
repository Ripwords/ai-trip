const UPDATE_EVERY_MS = 60 * 60 * 1000

/** Runs the worker, and listens to it: where a tapped notification points, and whether requests get through. */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const offline = useOffline()
  const savedCopy = useSavedCopy()
  let savedKey: string | undefined
  router.afterEach((_to, _from, failure) => {
    if (!failure) savedCopy.value = null
  })

  // The phone can say "online" on a network that reaches nothing, so the worker's word counts too.
  let unreachable = false
  const update = () => (offline.value = unreachable || !navigator.onLine)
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
      savedKey = "key" in message && typeof message.key === "string" ? message.key : undefined
      savedCopy.value = "state" in message && message.state === "ready" ? "ready" : "saved"
    }
    if (
      message.type === "copy-ready" &&
      savedCopy.value &&
      "key" in message &&
      message.key === savedKey
    ) {
      savedCopy.value = "ready"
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
