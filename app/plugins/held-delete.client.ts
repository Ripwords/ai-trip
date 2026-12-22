import { sendHeldFirst, useHeldDelete } from "~/composables/useHeldDelete"

/** Sends a held delete before any other change to a trip, and when the tab closes. */
export default defineNuxtPlugin(() => {
  const { flush } = useHeldDelete()

  // Not `globalThis.$fetch`: app code imports its own copy, which never sees a replacement.
  Object.assign(window, { fetch: sendHeldFirst(window.fetch.bind(window)) })

  window.addEventListener("pagehide", () => void flush({ keepalive: true }))
})
