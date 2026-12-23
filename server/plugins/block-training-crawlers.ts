import { blockedCrawlersRobotsTxt } from "#shared/utils/crawler-policy"

/**
 * Adds the training-crawler group to /robots.txt as text rather than as a
 * @nuxtjs/robots group. The module matches its groups against the visitor's
 * User-Agent and answers a blocked one with a noindex header and meta tag. On an
 * ISR page that answer can be cached, so one GPTBot visit could hand a noindex
 * page to everyone else, Googlebot included.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("robots:robots-txt", (context) => {
    context.robotsTxt = `${context.robotsTxt.trimEnd()}\n\n${blockedCrawlersRobotsTxt()}\n`
  })
})
