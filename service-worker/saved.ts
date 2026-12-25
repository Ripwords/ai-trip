import { EXPENSE_PAGE_SIZE_DEFAULT } from "../shared/utils/expense-list"
import { TRIP_LIMIT } from "../shared/utils/public-site"

type Store = Pick<Cache, "delete" | "put" | "keys">

export const WRITE_MARKER = "/__plantrip-write"

const MAX_ASSETS = 400
export const oldestAssets = (keys: readonly Request[]) =>
  keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))

/** Oldest out first. Re-saving moves an entry to the end. */
export async function keep(
  cache: Store,
  request: Request,
  response: Response,
  evict = excess,
  current: () => boolean = () => true,
) {
  // All of it before the old copy goes: a connection can drop halfway.
  const body = await response.blob()
  if (!current()) return false
  const { status, statusText, headers } = response
  await cache.delete(request)
  await cache.put(request, new Response(body, { status, statusText, headers }))
  const keys = await cache.keys()
  await Promise.all(evict(keys).map((key) => cache.delete(key)))
  return true
}

const EXTRA_LIMIT = 120
// The initial expense filters are empty. ofetch serializes these without "=".
export const TRIP_PARTS = [
  "",
  "/reservations",
  "/checklists",
  "/flights",
  "/members",
  "/logs?page=1&limit=5",
  "/ideas",
  "/participants",
  `/expenses?category&payerId&from&to&sort=createdAt&order=desc&limit=${EXPENSE_PAGE_SIZE_DEFAULT}`,
]
export const SUMMARY = "/expenses/summary?today="

/** Keep one of each essential per trip, plus the latest page with a tab selected. */
export function excess(keys: readonly Request[]): Request[] {
  const trips = new Set<string>()
  const kept = new Set<string>()
  let extras = 0
  const expired: Request[] = []
  for (let i = keys.length - 1; i >= 0; i--) {
    const key = keys[i]!
    const { pathname, search } = new URL(key.url)
    if (pathname === WRITE_MARKER) continue
    if (!search && ["/dashboard", "/flights", "/api/trips", "/api/flights"].includes(pathname))
      continue
    const page = /^\/trips\/([^/]+)\/?$/.exec(pathname)
    const api = /^\/api\/trips\/([^/]+)(.*)$/.exec(pathname)
    const part = (api?.[2] ?? "") + search
    const id =
      page?.[1] ?? (TRIP_PARTS.includes(part) || part.startsWith(SUMMARY) ? api?.[1] : undefined)
    if (!id) {
      if (++extras > EXTRA_LIMIT) expired.push(key)
      continue
    }
    const slot = page ? id + (search ? ":tab" : ":page") : pathname
    if (kept.has(slot) || (!trips.has(id) && trips.size >= TRIP_LIMIT)) {
      expired.push(key)
      continue
    }
    trips.add(id)
    kept.add(slot)
  }
  return expired
}

const TRIP = /^(?:\/api)?\/trips\/([^/]+)\/?$/

/** Deleted, or no longer shared with this person. A refused trip takes all its parts along. */
export async function refused(
  cache: Store,
  request: Request,
  pending?: Map<string, symbol>,
): Promise<void> {
  const trip = TRIP.exec(new URL(request.url).pathname)?.[1]
  const belongs = (url: string) => {
    const path = new URL(url).pathname
    return trip && path !== WRITE_MARKER && path.split("/").includes(trip)
  }
  if (pending) {
    for (const url of pending.keys()) if (url === request.url || belongs(url)) pending.delete(url)
  }
  await cache.delete(request)
  if (!trip) return
  const parts = (await cache.keys()).filter((key) => belongs(key.url))
  await Promise.all(parts.map((key) => cache.delete(key)))
}
