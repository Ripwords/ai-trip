import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import {
  BLOCKED_AI_CRAWLERS,
  blockedCrawlersRobotsTxt,
  DISALLOWED_PREFIXES,
  NOINDEX_PREFIXES,
  noindexRouteRules,
} from "./crawler-policy"
import { PUBLIC_PAGES } from "./public-site"

const root = fileURLToPath(new URL("../..", import.meta.url))
const config = readFileSync(`${root}/nuxt.config.ts`, "utf8")

const pageRoutes = readdirSync(`${root}/app/pages`, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".vue"))
  .map((file) => `/${file.replace(/\.vue$/, "").replace(/(^|\/)index$/, "")}`)

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

describe("crawler policy", () => {
  it("makes every page either public or noindex, never undecided", () => {
    const publicPaths = PUBLIC_PAGES.map((page) => page.path)
    const undecided = pageRoutes.filter(
      (route) =>
        !publicPaths.includes(route) && !NOINDEX_PREFIXES.some((prefix) => under(route, prefix)),
    )
    assert.deepEqual(undecided, [], "add these to PUBLIC_PAGES or to crawler-policy.ts")
    for (const path of publicPaths) assert.ok(pageRoutes.includes(path), `${path} has no page`)
  })

  it("does not block a public page, given that robots.txt matches by prefix", () => {
    for (const { path } of PUBLIC_PAGES) {
      const hit = ["/api", ...DISALLOWED_PREFIXES].filter((prefix) => path.startsWith(prefix))
      assert.deepEqual(hit, [], `${path} is disallowed`)
    }
  })

  it("lets link previews fetch shared trips and recaps, which are noindex instead", () => {
    for (const path of ["/shared/token", "/r/token"]) {
      assert.ok(!DISALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix)))
      assert.ok(NOINDEX_PREFIXES.some((prefix) => under(path, prefix)))
    }
    assert.equal(noindexRouteRules()["/shared/**"]?.robots, "noindex, nofollow")
  })

  it("blocks training crawlers and leaves AI search and assistants alone", () => {
    const agents = blockedCrawlersRobotsTxt()
      .split("\n")
      .filter((line) => line.startsWith("User-agent: "))
      .map((line) => line.slice("User-agent: ".length))
    assert.deepEqual(agents, [...BLOCKED_AI_CRAWLERS])
    for (const bot of ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended"])
      assert.ok(agents.includes(bot), `${bot} should be blocked`)
    for (const bot of [
      "OAI-SearchBot",
      "ChatGPT-User",
      "Claude-SearchBot",
      "Claude-User",
      "PerplexityBot",
      "Perplexity-User",
      "Googlebot",
      "Bingbot",
      "Applebot",
      "*",
    ])
      assert.ok(!agents.includes(bot), `${bot} should not be blocked`)
    assert.match(blockedCrawlersRobotsTxt(), /\nDisallow: \/$/)
  })

  it("keeps the crawler block out of the module, which would noindex by User-Agent", () => {
    assert.doesNotMatch(config, /blockAiBots|blockNonSeoBots/)
  })

  it("wires the lists into the config", () => {
    assert.match(config, /disallow: \["\/api", \.\.\.DISALLOWED_PREFIXES\]/)
    assert.match(config, /\.\.\.noindexRouteRules\(\)/)
    assert.match(config, /excludeAppSources: true/)
  })
})
