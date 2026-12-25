import { SAVED_CACHE } from "../shared/utils/saved-copies"
import { excess, keep, refused, TRIP_PARTS, SUMMARY, WRITE_MARKER } from "./saved"

const SAVED_AFTER_MS = 4000
const REFRESH_AFTER_MS = 10 * 60 * 1000

type Store = Pick<Cache, "match" | "delete" | "put" | "keys">
interface Storage {
  open(name: string): Promise<Store>
  delete(name: string): Promise<boolean>
}

const VERSION = "x-plantrip-write"

function marker(origin: string) {
  return new Request(new URL(WRITE_MARKER, origin))
}

// No marker yet means no local changes. An unreadable or unfinished one is unsafe.
async function version(cache: Store, origin: string) {
  const entry = await cache.match(marker(origin))
  return entry ? entry.headers.get(VERSION) : ""
}

function current(copy: Response, revision: string | null) {
  return revision !== null && (copy.headers.get(VERSION) ?? "") === revision
}

/** Only documents whose navigation we saw qualify. A worker restart fails closed. */
export class FirstLoads {
  private documents = new Map<
    string,
    { seen: Set<string> | null; saved: "saved" | "ready" | null }
  >()

  start(id: string) {
    if (!id) return
    if (this.documents.size >= 32) this.documents.delete(this.documents.keys().next().value ?? "")
    this.documents.set(id, { seen: new Set(), saved: null })
  }

  wrote(id: string) {
    const document = this.documents.get(id)
    if (document) document.seen = null
  }

  markSaved(id: string, state: "saved" | "ready") {
    const document = this.documents.get(id)
    if (document) document.saved = state
  }

  usedCopy(id: string) {
    return this.documents.get(id)?.saved
  }

  first(id: string, url: string) {
    const seen = this.documents.get(id)?.seen
    if (!seen || seen.has(url) || seen.size >= 100) return
    seen.add(url)
    return () => this.documents.get(id)?.seen === seen
  }
}

export class SavedCopies {
  // Only the newest request for an address may update it, even if an earlier
  // read is still downloading after the user has made a change.
  private pending = new Map<string, symbol>()
  private writes = 0

  constructor(
    private storage: Storage,
    private network: (request: Request) => Promise<Response>,
    private delay = SAVED_AFTER_MS,
  ) {}

  async write(request: Request, waitUntil?: (task: Promise<void>) => void) {
    this.writes++
    const cache = await this.storage.open(SAVED_CACHE).catch(async () => {
      await this.storage.delete(SAVED_CACHE).catch(() => {})
      return null
    })
    const mark = async () => {
      this.pending.clear()
      if (!cache) return
      const headers = new Headers()
      if (!this.writes) headers.set(VERSION, crypto.randomUUID())
      try {
        await cache.put(marker(request.url), new Response(null, { headers }))
      } catch {
        // Never leave a previous version looking current if recording a change failed.
        await this.storage.delete(SAVED_CACHE).catch(() => {})
      }
    }
    await mark()
    const finish = () => {
      this.writes--
      return mark()
    }
    let streaming = false
    try {
      const response = await this.network(request)
      if (response.status === 401) await this.storage.delete(SAVED_CACHE).catch(() => {})
      // A discussion can still write to the trip log after the headers arrive.
      if (waitUntil && response.headers.get("content-type")?.startsWith("text/event-stream")) {
        waitUntil(response.clone().arrayBuffer().then(finish, finish))
        streaming = true
      }
      return response
    } finally {
      if (!streaming) await finish()
    }
  }

  private async remember(
    cache: Promise<Store>,
    request: Request,
    response: Response,
    token: symbol,
    revision: string | null,
  ) {
    if (response.status === 401 || response.type === "opaqueredirect") {
      this.pending.clear()
      await this.storage.delete(SAVED_CACHE)
      return
    }
    if (response.status === 403 || response.status === 404)
      return refused(await cache, request, this.pending)
    const type = response.headers.get("content-type") ?? ""
    if (
      revision === null ||
      response.status !== 200 ||
      !/^(text\/html|application\/json)/.test(type)
    )
      return false
    const headers = new Headers(response.headers)
    headers.set(VERSION, revision)
    if (!headers.has("date")) headers.set("date", new Date().toUTCString())
    return keep(
      await cache,
      request,
      new Response(response.body, { headers }),
      excess,
      () => this.pending.get(request.url) === token,
    )
  }

  private fetchAndSave(cache: Promise<Store>, request: Request) {
    const token = Symbol()
    this.pending.set(request.url, token)
    // Stamp the copy with the version from BEFORE the request. A read spanning
    // an edit cannot become current just because its response arrived last.
    const revision = cache.then((store) => version(store, request.url)).catch(() => null)
    const network = revision.then(() => this.network(request))
    const saving = network
      .then(async (response) =>
        this.remember(cache, request, response.clone(), token, await revision),
      )
      .catch(() => false)
      .finally(() => {
        if (this.pending.get(request.url) === token) this.pending.delete(request.url)
      })
    return { network, saving, revision }
  }

  async read(
    request: Request,
    allowTimeout: (() => boolean) | undefined,
    waitUntil: (work: Promise<void>) => void,
  ) {
    // Open before fetching. Deleting the named cache detaches this handle, so a
    // late answer can never write into a subsequent session's cache.
    const cache = this.storage.open(SAVED_CACHE)
    const { network, saving, revision } = this.fetchAndSave(cache, request)
    waitUntil(saving.then(() => {}))
    const live = network.then((response) => ({ response, saved: false as const }))
    if (!allowTimeout) return live
    let timer: ReturnType<typeof setTimeout> | undefined
    const fallback = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.delay)
    }).then(async () => {
      try {
        const initial = await revision
        if (initial === null) return live
        const store = await this.storage.open(SAVED_CACHE)
        const copy = await store.match(request)
        if (
          copy &&
          current(copy, initial) &&
          (await version(store, request.url)) === initial &&
          !this.writes &&
          allowTimeout()
        )
          return { response: copy, saved: true as const, saving }
      } catch {
        // Without a reliable marker, keep waiting for the network.
      }
      return live
    })
    try {
      return await Promise.race([live, fallback])
    } finally {
      clearTimeout(timer)
    }
  }

  async warm(origin: string, id: string, today: string, afterWrite = false) {
    if (!/^[\w-]+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return
    const trip = "/api/trips/" + id
    // SSR puts these reads in the HTML, out of sight of the service worker.
    const paths = ["/trips/" + id, ...TRIP_PARTS.map((part) => trip + part), trip + SUMMARY + today]
    const cache = this.storage.open(SAVED_CACHE)
    const store = await cache
    const revision = await version(store, origin)
    if (revision === null || (afterWrite && !revision)) return
    if (revision) {
      for (const key of await store.keys()) {
        const { pathname, search } = new URL(key.url)
        if (pathname === "/trips/" + id && search) paths.push(pathname + search)
      }
    }
    await Promise.allSettled(
      paths.map(async (path) => {
        const request = new Request(origin + path, { redirect: "manual" })
        const copy = await store.match(request)
        const date = copy?.headers.get("date")
        if (
          copy &&
          current(copy, revision) &&
          (afterWrite || !date || Date.parse(date) >= Date.now() - REFRESH_AFTER_MS)
        )
          return
        if (this.pending.has(request.url)) return
        await this.fetchAndSave(cache, request).saving
      }),
    )
  }
}
