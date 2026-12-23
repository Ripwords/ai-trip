import type { PublicPage } from "#shared/utils/public-site"

const OG_IMAGE_ALT =
  "Plantrip, the AI trip planner with real places, beside a sample day in Kyoto with three stops"

/** Title, description, link-preview tags and WebPage data for a public page. */
export function usePublicPageSeo(page: PublicPage) {
  const site = useSiteConfig()
  // Link-preview crawlers only accept an absolute image address.
  const image = new URL("/og.png", site.url || "http://localhost:3000").href

  useSeoMeta({
    title: page.title,
    description: page.description,
    ogTitle: page.title,
    ogDescription: page.description,
    ogImage: image,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageType: "image/png",
    ogImageAlt: OG_IMAGE_ALT,
    twitterTitle: page.title,
    twitterDescription: page.description,
    twitterImage: image,
    twitterImageAlt: OG_IMAGE_ALT,
  })
  useSchemaOrg([defineWebPage({ name: page.title, description: page.description })])
}
