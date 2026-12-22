/**
 * How much of the page the on-screen keyboard hides, for sheets to stay above.
 * Android resizes the page itself (see the viewport tag), so this is zero there;
 * iOS only shrinks the visual viewport.
 */
export default defineNuxtPlugin(() => {
  const view = window.visualViewport
  if (!view) return
  const update = () => {
    const hidden = view.scale > 1.05 ? 0 : window.innerHeight - view.height - view.offsetTop
    document.documentElement.style.setProperty("--keyboard-inset", `${Math.max(0, hidden)}px`)
  }
  view.addEventListener("resize", update)
  view.addEventListener("scroll", update)
})
