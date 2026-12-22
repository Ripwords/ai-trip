import { closeTopLayer, hasLayers } from "../utils/back-layers"

/**
 * Back closes what is open on top before it leaves the page, as in a phone app.
 *
 * While something is open the page has a second history entry, a copy of its
 * own. Going back from the copy to the page is ours and the router never hears
 * of it. The copy stays after a sheet is closed by its own button: removing it
 * there could race a navigation the same tap started. The next Back skips it.
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()

  const readCopy = (state: unknown): number | null => {
    if (typeof state !== "object" || state === null) return null
    const position: unknown = Reflect.get(state, "layerOver")
    return typeof position === "number" ? position : null
  }
  const positionOf = (state: unknown): unknown =>
    typeof state === "object" && state !== null ? Reflect.get(state, "position") : undefined

  /** The router position of the page whose copy is showing, or null on a page itself. */
  let over = readCopy(history.state)

  function layerOpened() {
    if (over !== null) return
    const position = positionOf(history.state)
    if (typeof position !== "number") return
    history.pushState({ ...history.state, layerOver: position }, "")
    over = position
  }

  router.afterEach(() => {
    over = readCopy(history.state)
  })

  window.addEventListener(
    "popstate",
    (event) => {
      const cameFrom = over
      over = readCopy(event.state)

      if (over !== null) {
        if (hasLayers()) return
        event.stopImmediatePropagation()
        over = null
        history.back()
        return
      }
      if (cameFrom === null || positionOf(event.state) !== cameFrom) return

      event.stopImmediatePropagation()
      const { href } = router.resolve(router.currentRoute.value.fullPath)
      if (!closeTopLayer()) {
        history.back()
        return
      }
      history.replaceState(event.state, "", href)
      // It may have refused, or asked first. Either way there is still something to close.
      void nextTick(() => {
        if (hasLayers()) layerOpened()
      })
    },
    { capture: true },
  )

  return { provide: { layerOpened } }
})
