type Store = Pick<Cache, "delete" | "put" | "keys">

/** Oldest out first. Re-saving moves an entry to the end. */
export async function keep(
  cache: Store,
  request: Request,
  response: Response,
  max: number,
): Promise<void> {
  // All of it before the old copy goes: a connection can drop halfway.
  const body = await response.blob()
  const { status, statusText, headers } = response
  await cache.delete(request)
  await cache.put(request, new Response(body, { status, statusText, headers }))
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)))
}

const TRIP = /^(?:\/api)?\/trips\/([^/]+)\/?$/

/** Deleted, or no longer shared with this person. A refused trip takes all its parts along. */
export async function refused(cache: Store, request: Request): Promise<void> {
  await cache.delete(request)
  const trip = TRIP.exec(new URL(request.url).pathname)?.[1]
  if (!trip) return
  const parts = (await cache.keys()).filter((key) =>
    new URL(key.url).pathname.split("/").includes(trip),
  )
  await Promise.all(parts.map((key) => cache.delete(key)))
}
