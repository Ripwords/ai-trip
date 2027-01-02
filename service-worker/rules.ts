import type { PushPayload } from "../shared/utils/notifications"

/**
 * asset       hashed file, so the saved copy is always right
 * saved-*     from the network, with the last copy kept for when there is none
 * write       bypass saved copies until the change finishes
 * stream      a change we only note. Answering it would hide Cancel from the server, which
 *             then finishes the turn and charges for it
 * page        from the network, with an offline page when there is none
 * none        not ours to answer
 */
export type Rule = "asset" | "write" | "stream" | "saved-page" | "saved-data" | "page" | "none"

const ASSET = /^\/(_nuxt|_fonts|api\/_nuxt_icon)\//
const SAVED_PAGE = /^\/(dashboard|flights|trips\/[^/]+)\/?$/
const SAVED_DATA = /^\/api\/(trips|flights|visa)(\/|$)/

export function ruleFor(request: Pick<Request, "method" | "mode" | "url">, origin: string): Rule {
  const url = new URL(request.url)
  if (url.origin !== origin) return "none"
  if (request.method !== "GET") {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return "none"
    const path = url.pathname.replace(/\/$/, "")
    // Automatic reviews and import previews are reads sent as POST.
    if (/^\/api\/trips\/[^/]+\/review$/.test(path) || path === "/api/flights/import/preview")
      return "none"
    if (/^\/api\/trips\/[^/]+\/discuss$/.test(path)) return "stream"
    return /^\/api\/(trips|flights|visited-countries|invites|shared\/[^/]+\/(copy|join)|mcp)(\/|$)/.test(
      path,
    )
      ? "write"
      : "none"
  }
  if (request.mode === "navigate") {
    if (url.pathname.startsWith("/api/")) return "none"
    return SAVED_PAGE.test(url.pathname) ? "saved-page" : "page"
  }
  if (ASSET.test(url.pathname)) return "asset"
  return SAVED_DATA.test(url.pathname) ? "saved-data" : "none"
}

const FALLBACK: PushPayload = {
  title: "Plantrip",
  body: "Something changed in one of your trips.",
  url: "/dashboard",
  tag: "plantrip",
}

export function notificationFrom(data: string | undefined): PushPayload {
  try {
    const sent: unknown = JSON.parse(data ?? "")
    if (typeof sent !== "object" || sent === null) return FALLBACK
    const read = (key: keyof PushPayload) => {
      const value: unknown = Reflect.get(sent, key)
      return typeof value === "string" && value ? value : FALLBACK[key]
    }
    return { title: read("title"), body: read("body"), url: read("url"), tag: read("tag") }
  } catch {
    return FALLBACK
  }
}

export function sameOriginPath(url: string, origin: string): string {
  const target = new URL(url, origin)
  return target.origin === origin ? target.pathname + target.search + target.hash : "/dashboard"
}
