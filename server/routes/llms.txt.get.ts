import { buildLlmsTxt } from "../lib/llms-txt"

export default defineEventHandler((event) => {
  setHeader(event, "Content-Type", "text/plain; charset=utf-8")
  setHeader(event, "Cache-Control", "public, max-age=3600")
  return buildLlmsTxt(getSiteConfig(event).url)
})
