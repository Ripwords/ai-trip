import { needsHeldFlush, useHeldDelete } from "~/composables/useHeldDelete"

/**
 * Sends a held delete before any other change to a trip, and when the tab closes.
 * Raw `fetch` calls (the chat stream) must call `flush()` themselves.
 */
export default defineNuxtPlugin(() => {
  const { flush } = useHeldDelete()

  globalThis.$fetch = globalThis.$fetch.create({
    async onRequest({ request, options }) {
      const url = typeof request === "string" ? request : request.url
      if (needsHeldFlush(url, options.method)) await flush()
    },
  }) as typeof globalThis.$fetch

  window.addEventListener("pagehide", () => void flush({ keepalive: true }))
})
