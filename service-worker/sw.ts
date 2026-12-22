import { SAVED_CACHE } from "../shared/utils/saved-copies"
import { offlinePage } from "./offline-page"
import { notificationFrom, ruleFor, sameOriginPath } from "./rules"

declare const self: ServiceWorkerGlobalScope

const ASSET_CACHE = "plantrip-assets"
const MAX_ASSETS = 400
const MAX_SAVED = 80

self.addEventListener("install", () => {
  void self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const mine = new Set([ASSET_CACHE, SAVED_CACHE])
      const names = await caches.keys()
      await Promise.all(names.filter((name) => !mine.has(name)).map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

/** Oldest out first. Re-saving moves an entry to the end. */
async function keep(cacheName: string, request: Request, response: Response, max: number) {
  const cache = await caches.open(cacheName)
  await cache.delete(request)
  await cache.put(request, response)
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)))
}

async function asset(event: FetchEvent): Promise<Response> {
  const saved = await caches.match(event.request, { cacheName: ASSET_CACHE })
  if (saved) return saved
  const response = await fetch(event.request)
  if (response.status === 200)
    event.waitUntil(keep(ASSET_CACHE, event.request, response.clone(), MAX_ASSETS))
  return response
}

async function remember(request: Request, response: Response) {
  // Signed out, or sent to sign in: nothing saved may outlive the session.
  if (response.status === 401 || response.type === "opaqueredirect") {
    await caches.delete(SAVED_CACHE)
    return
  }
  // Deleted, or no longer shared with this person.
  if (response.status === 403 || response.status === 404) {
    await (await caches.open(SAVED_CACHE)).delete(request)
    return
  }
  const type = response.headers.get("content-type") ?? ""
  if (response.status === 200 && /^(text\/html|application\/json)/.test(type))
    await keep(SAVED_CACHE, request, response, MAX_SAVED)
}

/**
 * The same page saved under another tab. Sent as a redirect, because Vue can
 * only take over HTML at the address it was rendered for.
 */
async function savedElsewhere(request: Request): Promise<Response | null> {
  const { pathname, href } = new URL(request.url)
  const keys = await (await caches.open(SAVED_CACHE)).keys()
  const other = keys.find((key) => key.url !== href && new URL(key.url).pathname === pathname)
  return other ? Response.redirect(other.url) : null
}

let reachable = true

async function setReachable(yes: boolean) {
  if (reachable === yes) return
  reachable = yes
  for (const client of await self.clients.matchAll({ type: "window" }))
    client.postMessage({ type: "reachable", yes })
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "reachable?")
    event.source?.postMessage({ type: "reachable", yes: reachable })
})

async function saved(event: FetchEvent): Promise<Response> {
  try {
    const response = await fetch(event.request)
    event.waitUntil(setReachable(true))
    event.waitUntil(remember(event.request, response.clone()))
    return response
  } catch (error) {
    // Leaving a page cancels its requests, which says nothing about the connection.
    if (!event.request.signal.aborted) event.waitUntil(setReachable(false))
    const copy = await caches.match(event.request, { cacheName: SAVED_CACHE })
    if (copy) return copy
    if (event.request.mode !== "navigate") throw error
    return (await savedElsewhere(event.request)) ?? offline()
  }
}

async function offline(): Promise<Response> {
  return offlinePage(!!(await caches.match("/dashboard", { cacheName: SAVED_CACHE })))
}

self.addEventListener("fetch", (event) => {
  switch (ruleFor(event.request, self.location.origin)) {
    case "asset":
      return event.respondWith(asset(event))
    case "saved-page":
    case "saved-data":
      return event.respondWith(saved(event))
    case "page":
      return event.respondWith(fetch(event.request).catch(offline))
    case "none":
  }
})

self.addEventListener("push", (event) => {
  const { title, body, url, tag } = notificationFrom(event.data?.text())
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: "/pwa-192x192.png",
      data: { url },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const data: { url?: string } | null = event.notification.data
  const path = sameOriginPath(data?.url ?? "/dashboard", self.location.origin)
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      if (!open) return self.clients.openWindow(path)
      await open.focus()
      // The app moves itself, so an unsaved form gets the chance to object.
      open.postMessage({ type: "open", path })
    })(),
  )
})

self.addEventListener("pushsubscriptionchange", (raw) => {
  const event = raw as PushSubscriptionChangeEvent
  event.waitUntil(
    (async () => {
      const options = event.oldSubscription?.options
      const next =
        event.newSubscription ??
        (options ? await self.registration.pushManager.subscribe(options) : null)
      if (!next) return
      await fetch("/api/user/notifications/devices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      })
    })(),
  )
})
