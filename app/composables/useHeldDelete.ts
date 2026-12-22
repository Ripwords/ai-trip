import { ref } from "vue"
import { pausableTimer, type PausableTimer } from "../utils/pausable-timer"

/** How long the Undo button is offered. */
export const UNDO_MS = 8000
/** Slightly longer than the button is shown, so a last-moment Undo always works. */
export const HELD_DELETE_MS = UNDO_MS + 400

interface HeldDelete {
  tripId: string
  activityId: string
  /** The delete is on its way, so Undo no longer works. */
  onSent?: () => void
  onSettled?: () => void | Promise<void>
  onError?: () => void | Promise<void>
}

// Shared by the page and the request plugin, so it lives outside the composable.
const heldIds = ref<ReadonlySet<string>>(new Set())
let pending: { item: HeldDelete; timer: PausableTimer } | null = null
const sending = new Map<string, Promise<void>>()

function setHidden(activityId: string, hidden: boolean) {
  const next = new Set(heldIds.value)
  if (hidden) next.add(activityId)
  else next.delete(activityId)
  heldIds.value = next
}

function statusOf(error: unknown): number | undefined {
  return error instanceof Error && "statusCode" in error ? Number(error.statusCode) : undefined
}

async function send(item: HeldDelete, url: string, keepalive: boolean) {
  let deleted = true
  try {
    await $fetch(url, { method: "DELETE", keepalive })
  } catch (error: unknown) {
    // 404 means someone else already removed it.
    deleted = statusOf(error) === 404
  }
  sending.delete(url)
  // A deleted stop stays hidden, so a refresh already in flight can't show it again.
  if (!deleted) setHidden(item.activityId, false)
  void (deleted ? item.onSettled?.() : item.onError?.())
}

/** Sends a held delete now. Resolves once every delete has finished; never rejects. */
async function flush({ keepalive = false } = {}): Promise<void> {
  if (pending) {
    const { item, timer } = pending
    pending = null
    timer.cancel()
    item.onSent?.()
    const url = `/api/trips/${item.tripId}/activities/${item.activityId}`
    // Listed before the request starts, or the delete would wait for itself.
    let resolve = () => {}
    sending.set(url, new Promise<void>((done) => (resolve = done)))
    void send(item, url, keepalive).finally(resolve)
  }
  await Promise.all(sending.values())
}

function hold(item: HeldDelete) {
  void flush()
  setHidden(item.activityId, true)
  pending = { item, timer: pausableTimer(HELD_DELETE_MS, () => void flush()) }
}

/** False when the delete was already sent. */
function undo(activityId: string): boolean {
  if (pending?.item.activityId !== activityId) return false
  pending.timer.cancel()
  pending = null
  setHidden(activityId, false)
  return true
}

/** Stops the clock while the Undo message is being read. */
function pause(activityId: string) {
  if (pending?.item.activityId === activityId) pending.timer.pause()
}

function resume(activityId: string) {
  if (pending?.item.activityId === activityId) pending.timer.resume()
}

/** Whether a request must wait for the held delete, so the server never works from a removed stop. */
export function needsHeldFlush(url: string, method: string | undefined): boolean {
  if (!url.startsWith("/api/trips/") || sending.has(url)) return false
  // Checks run by themselves after a change, so they would end every Undo early.
  if (url.endsWith("/review")) return false
  return (method ?? "GET").toUpperCase() !== "GET"
}

export function useHeldDelete() {
  return { heldIds, hold, undo, pause, resume, flush }
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

/** Wraps the browser's `fetch`, which every request ends up in, so none can skip the held delete. */
export function sendHeldFirst(fetch: Fetch): Fetch {
  return async (input, init) => {
    const isRequest = input instanceof Request
    const path = new URL(isRequest ? input.url : input, "http://relative").pathname
    if (needsHeldFlush(path, init?.method ?? (isRequest ? input.method : undefined))) await flush()
    return fetch(input, init)
  }
}
