import { SAVED_CACHE } from "../shared/utils/saved-copies"
import { keep, refused, TRIP_PARTS, SUMMARY } from "./saved"

const SAVED_AFTER_MS = 4000
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000

type Store = Pick<Cache, "match" | "delete" | "put" | "keys">
interface Storage {
  open(name: string): Promise<Store>
  delete(name: string): Promise<boolean>
}

/** Only documents whose navigation we saw qualify. A worker restart fails closed. */
export class FirstLoads {
  private documents = new Map<string, { seen: Set<string> | null; saved: boolean }>()

  start(id: string) {
    if (!id) return
    if (this.documents.size >= 32) this.documents.delete(this.documents.keys().next().value ?? "")
    this.documents.set(id, { seen: new Set(), saved: false })
  }

  wrote(id: string) {
    const document = this.documents.get(id)
    if (document) document.seen = null
  }

  markSaved(id: string) {
    const document = this.documents.get(id)
    if (document) document.saved = true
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

  constructor(
    private storage: Storage,
    private network: (request: Request) => Promise<Response>,
    private delay = SAVED_AFTER_MS,
  ) {}

  private async remember(
    cache: Promise<Store>,
    request: Request,
    response: Response,
    token: symbol,
  ) {
    if (response.status === 401 || response.type === "opaqueredirect") {
      this.pending.clear()
      await this.storage.delete(SAVED_CACHE)
      return
    }
    if (response.status === 403 || response.status === 404)
      return refused(await cache, request, this.pending)
    const type = response.headers.get("content-type") ?? ""
    if (response.status === 200 && /^(text\/html|application\/json)/.test(type)) {
      await keep(
        await cache,
        request,
        response,
        undefined,
        () => this.pending.get(request.url) === token,
      )
    }
  }

  private fetchAndSave(cache: Promise<Store>, request: Request) {
    const token = Symbol()
    this.pending.set(request.url, token)
    const network = this.network(request)
    const saving = network
      .then(
        (response) => this.remember(cache, request, response.clone(), token),
        () => {},
      )
      .finally(() => {
        if (this.pending.get(request.url) === token) this.pending.delete(request.url)
      })
    return { network, saving }
  }

  async read(
    request: Request,
    allowTimeout: (() => boolean) | undefined,
    waitUntil: (work: Promise<void>) => void,
  ) {
    // Open before fetching. Deleting the named cache detaches this handle, so a
    // late answer can never write into a subsequent session's cache.
    const cache = this.storage.open(SAVED_CACHE)
    const { network, saving } = this.fetchAndSave(cache, request)
    waitUntil(saving)
    const live = network.then((response) => ({ response, saved: false }))
    if (!allowTimeout) return live
    let timer: ReturnType<typeof setTimeout> | undefined
    const fallback = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.delay)
    }).then(async () => {
      const copy = await this.storage
        .open(SAVED_CACHE)
        .then((store) => store.match(request))
        .catch(() => undefined)
      return copy && allowTimeout() ? { response: copy, saved: true } : live
    })
    try {
      return await Promise.race([live, fallback])
    } finally {
      clearTimeout(timer)
    }
  }

  async warm(origin: string, id: string, today: string) {
    if (!/^[\w-]+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return
    const trip = "/api/trips/" + id
    // SSR puts these reads in the HTML, out of sight of the service worker.
    const paths = ["/trips/" + id, ...TRIP_PARTS.map((part) => trip + part), trip + SUMMARY + today]
    const cache = this.storage.open(SAVED_CACHE)
    await Promise.allSettled(
      paths.map(async (path) => {
        const request = new Request(origin + path, { redirect: "manual" })
        const copy = await (await cache).match(request)
        const date = copy?.headers.get("date")
        if (copy && (!date || Date.parse(date) >= Date.now() - REFRESH_AFTER_MS)) return
        if (this.pending.has(request.url)) return
        await this.fetchAndSave(cache, request).saving
      }),
    )
  }
}
