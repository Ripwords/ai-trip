import type { BetterAuthClientPlugin } from "better-auth/client"

export type FetchPlugin = NonNullable<BetterAuthClientPlugin["fetchPlugins"]>[number]

/**
 * Stands in for fetch plugins that are too big for the first script. Requests
 * wait for them, so nothing goes out without their headers. If they cannot be
 * loaded the request goes out bare, and the server decides what to do with it.
 */
export function lazyFetchPlugin(load: () => Promise<FetchPlugin[]>): FetchPlugin {
  const loaded = () => load().catch((): FetchPlugin[] => [])
  return {
    id: "lazy",
    name: "lazy",
    hooks: {
      async onRequest(context) {
        for (const plugin of await loaded()) {
          Object.assign(context, await plugin.hooks?.onRequest?.(context))
        }
        return context
      },
      async onResponse(context) {
        for (const plugin of await loaded()) {
          const result = await plugin.hooks?.onResponse?.(context)
          if (result instanceof Response) context.response = result
          else if (result) context.response = result.response
        }
        return context
      },
    },
  }
}

const loadSentinel = async () => (await import("./sentinel-client")).fetchPlugins ?? []

/** Sentinel identifies the browser once the page has loaded, as it does when bundled. */
export function lazySentinelClient(): BetterAuthClientPlugin {
  if (import.meta.server) return { id: "sentinel" }
  const start = () => void loadSentinel().catch(() => {})
  if (document.readyState === "complete") start()
  else window.addEventListener("load", start, { once: true })
  return { id: "sentinel", fetchPlugins: [lazyFetchPlugin(loadSentinel)] }
}
