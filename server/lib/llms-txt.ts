import {
  GUIDES,
  HOME_PAGE,
  LANDING_FAQS,
  PRODUCT_DEFINITION,
  PRODUCT_FEATURES,
  type PublicPage,
} from "#shared/utils/public-site"

/** /llms.txt (llmstxt.org), built from the same text as the pages so it needs no upkeep. */
export function buildLlmsTxt(siteUrl: string): string {
  const link = (page: PublicPage) =>
    `- [${page.name}](${new URL(page.path, siteUrl).href}): ${page.description}`

  return [
    "# Plantrip",
    `> ${PRODUCT_DEFINITION}`,
    PRODUCT_FEATURES.map((feature) => `- ${feature}`).join("\n"),
    "## Pages",
    [HOME_PAGE, ...GUIDES].map(link).join("\n"),
    "## Common questions",
    ...LANDING_FAQS.map(({ question, answer }) => `### ${question}\n\n${answer}`),
  ]
    .join("\n\n")
    .concat("\n")
}
