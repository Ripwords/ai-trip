/** Listens to the worker: where a tapped notification points, and whether requests get through. */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const offline = useOffline()

  // The phone can say "online" on a network that reaches nothing, so the worker's word counts too.
  let unreachable = false
  const update = () => (offline.value = unreachable || !navigator.onLine)
  onNuxtReady(update)
  window.addEventListener("online", () => {
    unreachable = false
    update()
  })
  window.addEventListener("offline", update)

  if (!("serviceWorker" in navigator)) return
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const message = event.data
    if (typeof message !== "object" || message === null || !("type" in message)) return
    if (message.type === "open" && "path" in message && typeof message.path === "string") {
      void router.push(message.path)
    }
    if (message.type === "reachable" && "yes" in message) {
      unreachable = message.yes === false
      update()
    }
  })
  onNuxtReady(() => navigator.serviceWorker.controller?.postMessage({ type: "reachable?" }))
})
