import { closeTopLayer, hasLayers } from "../utils/back-layers"

/**
 * Back closes what is open on top before it leaves the page, as in a phone app.
 *
 * While something is open the page has a second history entry, a copy of its
 * own. Going back from the copy to the page is ours and the router never hears
 * of it. The copy stays after a sheet is closed by its own button: removing it
 * there could race a navigation the same tap started. The next Back skips it.
 *
 * Browsers call window's popstate listeners in the order they were added, so
 * this has to run before Nuxt's own router plugin (-20) to be heard first.
 */
export default defineNuxtPlugin({
  name: "back-layers",
  order: -30,
  setup(nuxtApp) {
    const readCopy = (state: unknown): number | null => {
      if (typeof state !== "object" || state === null) return null
      const position: unknown = Reflect.get(state, "layerOver")
      return typeof position === "number" ? position : null
    }
    const positionOf = (state: unknown): unknown =>
      typeof state === "object" && state !== null ? Reflect.get(state, "position") : undefined

    /** The router position of the page whose copy is showing, or null on a page itself. */
    let over = readCopy(history.state)
    /** Where the page on screen is. The browser is already elsewhere while a page decides whether to be left. */
    let page = positionOf(history.state)
    let onPage: (() => void) | null = null

    function layerOpened() {
      if (over !== null) return
      const position = positionOf(history.state)
      if (typeof position !== "number" || position !== page) return
      history.pushState({ ...history.state, layerOver: position }, "")
      over = position
    }

    /** Off the copy, for a page about to replace itself: replacing the copy would leave the page behind it. */
    function leaveCopy(): Promise<void> {
      if (over === null) return Promise.resolve()
      return new Promise((resolve) => {
        onPage = resolve
        history.back()
      })
    }

    // The router exists by now, and has not been anywhere yet.
    nuxtApp.hook("app:created", () => {
      useRouter().afterEach((_to, _from, failure) => {
        if (failure) return
        over = readCopy(history.state)
        page = positionOf(history.state)
      })
    })

    window.addEventListener("popstate", (event) =>
      nuxtApp.runWithContext(() => {
        const cameFrom = over
        over = readCopy(event.state)

        if (onPage) {
          event.stopImmediatePropagation()
          onPage()
          onPage = null
          return
        }
        if (over !== null) {
          if (hasLayers()) return
          event.stopImmediatePropagation()
          over = null
          history.back()
          return
        }
        if (cameFrom === null || positionOf(event.state) !== cameFrom) return

        event.stopImmediatePropagation()
        const router = useRouter()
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
      }),
    )

    return { provide: { layerOpened, leaveCopy } }
  },
})
