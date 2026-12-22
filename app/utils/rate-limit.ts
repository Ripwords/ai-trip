function read(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined
}

/** Both spent credits and a burst limit answer 429. Only spent credits carry this code. */
export function isOutOfCredits(e: unknown): boolean {
  return read(read(read(e, "data"), "data"), "code") === "out-of-credits"
}

const UNKNOWN_WAIT_MS = 15_000

/** How long until the server's one-minute burst limit lets us in again. */
export function rateLimitWaitMs(e: unknown, now = Date.now()): number {
  const headers = read(read(e, "response"), "headers")
  const reset = headers instanceof Headers ? headers.get("x-ratelimit-reset") : null
  const at = reset === null ? Number.NaN : Number(reset)
  if (!Number.isFinite(at)) return UNKNOWN_WAIT_MS
  return Math.min(60_000, Math.max(1_000, at - now))
}
