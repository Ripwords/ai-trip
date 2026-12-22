import type { PushPayload } from "../shared/utils/notifications"

/**
 * asset       hashed file, so the saved copy is always right
 * saved-*     from the network, with the last copy kept for when there is none
 * page        from the network, with an offline page when there is none
 * none        not ours to answer
 */
export type Rule = "asset" | "saved-page" | "saved-data" | "page" | "none"

const ASSET = /^\/(_nuxt|_fonts|api\/_nuxt_icon)\//
const SAVED_PAGE = /^\/(dashboard|flights|trips\/[^/]+)\/?$/
const SAVED_DATA = /^\/api\/(trips|flights|visa)(\/|$)/

export function ruleFor(request: Pick<Request, "method" | "mode" | "url">, origin: string): Rule {
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== origin) return "none"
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
