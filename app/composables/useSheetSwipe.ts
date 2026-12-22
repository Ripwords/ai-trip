import type { Ref } from "vue"
import { endsClosed, swipeIntent } from "../utils/sheet-swipe"

/** Things that use a downward drag themselves. */
const OWN_DRAG =
  "input[type='range'], textarea, select, canvas, [draggable='true'], [data-own-drag]"

/** The stylesheet draws the grip only where the panel sits on the bottom edge. */
const isSheetNow = (panel: HTMLElement) =>
  getComputedStyle(panel, "::before").content !== "none" && panel.matches(".sheet, .sheet-lg")

function isScrolledInside(from: Element, panel: HTMLElement): boolean {
  for (let el: Element | null = from; el; el = el === panel ? null : el.parentElement) {
    if (el.scrollTop > 0) return true
  }
  return false
}

/** Pulls a bottom sheet down with the finger. `close` may refuse, and the sheet springs back. */
export function useSheetSwipe(panelRef: Ref<HTMLElement | null>, close: () => void) {
  if (!import.meta.client) return
  let from: { x: number; y: number; at: number } | null = null
  let distance = 0

  function onStart(e: TouchEvent) {
    const panel = panelRef.value
    const touch = e.touches[0]
    from = null
    distance = 0
    if (!panel || !touch || e.touches.length > 1 || !(e.target instanceof Element)) return
    if (!isSheetNow(panel) || e.target.closest(OWN_DRAG)) return
    if (isScrolledInside(e.target, panel)) return
    from = { x: touch.clientX, y: touch.clientY, at: e.timeStamp }
  }

  function onMove(e: TouchEvent) {
    const panel = panelRef.value
    const touch = e.touches[0]
    if (!from || !panel || !touch) return
    const dy = touch.clientY - from.y
    if (distance === 0) {
      const intent = swipeIntent(touch.clientX - from.x, dy)
      if (intent === "undecided") return
      if (intent === "ignore") {
        from = null
        return
      }
    }
    if (e.cancelable) e.preventDefault()
    distance = Math.max(1, dy)
    panel.style.transition = "none"
    panel.style.transform = `translateY(${distance}px)`
  }

  async function onEnd(e: TouchEvent) {
    const panel = panelRef.value
    const started = from
    const pulled = distance
    from = null
    distance = 0
    if (!panel || !started || pulled === 0) return
    panel.style.transition = ""
    const ms = e.timeStamp - started.at
    if (e.type === "touchend" && endsClosed({ distance: pulled, ms, height: panel.offsetHeight })) {
      close()
      await nextTick()
      if (panelRef.value !== panel) return
    }
    panel.style.transition = "transform 0.2s ease-out"
    panel.style.transform = ""
    panel.addEventListener("transitionend", () => (panel.style.transition = ""), { once: true })
  }

  watch(
    panelRef,
    (panel, _, onCleanup) => {
      if (!panel) return
      panel.addEventListener("touchstart", onStart, { passive: true })
      panel.addEventListener("touchmove", onMove, { passive: false })
      panel.addEventListener("touchend", onEnd)
      panel.addEventListener("touchcancel", onEnd)
      onCleanup(() => {
        panel.removeEventListener("touchstart", onStart)
        panel.removeEventListener("touchmove", onMove)
        panel.removeEventListener("touchend", onEnd)
        panel.removeEventListener("touchcancel", onEnd)
      })
    },
    { immediate: true, flush: "post" },
  )
}
