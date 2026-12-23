/**
 * Who may crawl what. nuxt.config.ts, the robots.txt plugin and the tests all
 * read this file. It has no imports because nuxt.config.ts loads it directly.
 */

/** Off limits to every crawler, and served with a noindex header. */
export const DISALLOWED_PREFIXES = [
  "/dashboard",
  "/settings",
  "/trips",
  "/invite",
  "/travels",
  "/flights",
  "/explore",
  "/passport",
  "/recap",
  "/sign-in",
  "/oauth",
] as const

/**
 * Fetchable but never indexed. Shared trips and recaps have to stay out of the
 * robots.txt list: chat apps must fetch them to show a link preview, and a
 * search engine only sees a noindex on a page it is allowed to fetch.
 */
export const NOINDEX_ONLY_PREFIXES = ["/shared", "/r", "/auth"] as const

export const NOINDEX_PREFIXES: readonly string[] = [
  ...DISALLOWED_PREFIXES,
  ...NOINDEX_ONLY_PREFIXES,
]

/**
 * Crawlers that collect pages for model training or for resale, or whose
 * operator does not say. The bots that fetch pages for AI search and for a
 * person's question (OAI-SearchBot, ChatGPT-User, Claude-SearchBot,
 * Claude-User, PerplexityBot and so on) are left out on purpose: they follow
 * the `*` rules, so the private paths can never drift apart between groups.
 */
export const BLOCKED_AI_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "Google-Extended",
  "Google-CloudVertexBot",
  "Applebot-Extended",
  "meta-externalagent",
  "FacebookBot",
  "Amazonbot",
  "bedrockbot",
  "MistralAI-Training",
  "CCBot",
  "Bytespider",
  "cohere-ai",
  "AI2Bot",
  "Diffbot",
  "FirecrawlAgent",
  "ICC-Crawler",
  "ImagesiftBot",
  "omgili",
  "omgilibot",
  "Webzio-Extended",
  "SemrushBot-OCOB",
  "YandexAdditional",
  "YandexAdditionalBot",
] as const

export function noindexRouteRules(): Record<string, { robots: string }> {
  return Object.fromEntries(
    NOINDEX_PREFIXES.map((prefix) => [`${prefix}/**`, { robots: "noindex, nofollow" }]),
  )
}

export function blockedCrawlersRobotsTxt(): string {
  return [
    "# AI training crawlers. AI search and assistant bots follow the rules for *.",
    ...BLOCKED_AI_CRAWLERS.map((bot) => `User-agent: ${bot}`),
    "Disallow: /",
  ].join("\n")
}
