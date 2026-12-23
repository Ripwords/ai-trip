import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { isProtectedPath } from "../../app/utils/auth-redirect"
import { buildLlmsTxt } from "../../server/lib/llms-txt"
import { TOTAL_COUNTRIES } from "./countries"
import {
  COUNTRY_COUNT,
  GUIDES,
  LANDING_FAQS,
  MONTHLY_AI_CREDITS,
  PRODUCT_DEFINITION,
  PUBLIC_PAGES,
  TRIP_LIMIT,
} from "./public-site"
import { computeSettlement } from "./settlement"

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8")

const landing = read("app/pages/index.vue")
const publicSources = [
  "shared/utils/public-site.ts",
  "app/layouts/default.vue",
  "app/pages/index.vue",
  "app/components/PublicGuide.vue",
  ...GUIDES.map((guide) => `app/pages${guide.path}.vue`),
]

describe("public pages", () => {
  it("have a share image of the size the tags declare", () => {
    const png = readFileSync(fileURLToPath(new URL("../../public/og.png", import.meta.url)))
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
  })

  it("have a unique title and description that fit a search result", () => {
    assert.equal(new Set(PUBLIC_PAGES.map((page) => page.title)).size, PUBLIC_PAGES.length)
    assert.equal(new Set(PUBLIC_PAGES.map((page) => page.description)).size, PUBLIC_PAGES.length)
    for (const { path, title, description } of PUBLIC_PAGES) {
      assert.ok(`${title} | Plantrip`.length <= 65, `${path} title is too long`)
      assert.ok(description.length >= 110 && description.length <= 165, `${path} description`)
    }
  })

  it("open without signing in", () => {
    for (const { path } of PUBLIC_PAGES) assert.equal(isProtectedPath(path), false, path)
  })

  it("use no em dashes in what a visitor reads", () => {
    // Comments in <script> are ours; everything from the template on is the visitor's.
    for (const path of publicSources) {
      const source = read(path)
      const visible = path.endsWith(".vue") ? source.slice(source.indexOf("<template>")) : source
      assert.doesNotMatch(visible, /—/, path)
    }
  })

  it("send the landing sections visible, and hide them only in the browser", () => {
    assert.match(landing, /!waitingSections\.has\(idx\)/)
    const beforeMount = landing.slice(0, landing.indexOf("onMounted("))
    assert.doesNotMatch(beforeMount, /waitingSections\.add/)
  })
})

describe("public claims match the product", () => {
  it("states the real limits", () => {
    assert.equal(COUNTRY_COUNT, TOTAL_COUNTRIES)
    assert.match(
      read("server/utils/ai-limits.ts"),
      new RegExp(`MONTHLY_LIMIT = ${MONTHLY_AI_CREDITS}\\b`),
    )
    assert.match(read("server/lib/trip-copy.ts"), new RegExp(`MAX_TRIPS = ${TRIP_LIMIT}\\b`))
  })

  it("shows the settlement the app would work out for the group example", () => {
    const members = ["Ana", "Ben", "Cho"].map((name) => ({ userId: name, user: { name } }))
    const paid = (paidById: string, amount: string) => ({
      amount,
      amountInTripCurrency: amount,
      currencyCode: "USD",
      paidById,
      splits: null,
    })
    const { transfers } = computeSettlement([paid("Ana", "300"), paid("Ben", "90")], members, "USD")
    assert.deepEqual(
      transfers.map(({ fromName, toName, amount }) => [fromName, toName, amount]),
      [
        ["Cho", "Ana", 130],
        ["Ben", "Ana", 40],
      ],
    )
    assert.match(
      read("app/pages/group-trip-planner.vue"),
      /Cho pays Ana \$130, and Ben pays Ana \$40/,
    )
  })

  it("publishes no rating or review markup", () => {
    for (const path of publicSources)
      assert.doesNotMatch(read(path), /aggregateRating|defineReview/)
  })
})

describe("FAQ", () => {
  it("gives short answers to distinct questions", () => {
    assert.equal(new Set(LANDING_FAQS.map((faq) => faq.question)).size, LANDING_FAQS.length)
    for (const { question, answer } of LANDING_FAQS) {
      assert.match(question, /\?$/)
      assert.ok(answer.split(/\s+/).length <= 60, `${question} is answered at length`)
    }
  })

  it("marks up exactly the questions and answers it shows", () => {
    const faq = read("app/components/PublicFaq.vue")
    assert.match(faq, /props\.items\.map/)
    assert.match(faq, /name: question, acceptedAnswer: answer/)
    assert.match(faq, /v-for="item in items"/)
    assert.match(faq, /\{\{ item\.question \}\}/)
    assert.match(faq, /\{\{ item\.answer \}\}/)
    assert.doesNotMatch(faq, /<details|v-if|v-show/)
  })
})

describe("llms.txt", () => {
  const text = buildLlmsTxt("https://example.test")

  it("follows the llmstxt.org shape", () => {
    assert.ok(text.startsWith(`# Plantrip\n\n> ${PRODUCT_DEFINITION}\n`))
  })

  it("links every public page by absolute address, and nothing else", () => {
    const links = [...text.matchAll(/\]\((.*?)\)/g)].map((match) => match[1])
    assert.deepEqual(
      links,
      PUBLIC_PAGES.map((page) => `https://example.test${page.path}`),
    )
  })
})
