/**
 * The words the public site is built from. The pages, their meta tags, the
 * structured data, the footer, the sitemap and /llms.txt all read this file, so
 * they cannot disagree. Every claim here has to be true of the product; the
 * numbers are checked against the code in public-site.test.ts.
 *
 * nuxt.config.ts loads this file directly, so it must not import anything.
 */

export interface PublicPage {
  path: string
  /** Short name for links and breadcrumbs. */
  name: string
  /** Without the site name, which the title template adds. */
  title: string
  description: string
  /** One line for the cards that link to the page. */
  teaser: string
}

export const MONTHLY_AI_CREDITS = 100
export const TRIP_LIMIT = 50
export const COUNTRY_COUNT = 238

export const PRODUCT_DEFINITION =
  "Plantrip is a web-based AI trip planner for people who plan their own travel, alone or as a group. You pick a country and dates, and it drafts a day-by-day itinerary using places it finds on Google Maps. You can edit every part of it."

export const HOME_PAGE: PublicPage = {
  path: "/",
  name: "Home",
  title: "AI Trip Planner with Places Checked on Google Maps",
  description:
    "Plantrip is an AI trip planner. Pick a country and dates, get a day-by-day itinerary with places looked up on Google Maps, then edit it with friends.",
  teaser: "What Plantrip is and what it does.",
}

export const GUIDE_PAGES = {
  howItWorks: {
    path: "/how-it-works",
    name: "How it works",
    title: "How Plantrip's AI Itinerary Planner Works",
    description:
      "How Plantrip drafts a trip: AI suggests places, Google Maps confirms them, and you edit every day. With AI credit costs, limits and what to double-check.",
    teaser: "From dates to a day-by-day plan, what AI credits cost, and where to double-check.",
  },
  groupTripPlanner: {
    path: "/group-trip-planner",
    name: "Group trip planner",
    title: "Group Trip Planner: Plan, Vote and Split Costs",
    description:
      "Plan a trip together in Plantrip. Invite friends as editors or viewers, vote and comment on stops, split shared costs and see who pays whom.",
    teaser: "Who can do what, how voting works, and how shared costs are settled.",
  },
  beforeYouFly: {
    path: "/before-you-fly",
    name: "Before you fly",
    title: "Before You Fly: Visa, Passport and Flight Checks",
    description:
      "What to check before an international flight: visa rules, the six-month passport rule, layovers and flight times, and which of these Plantrip checks for you.",
    teaser: "Visa rules, the six-month passport rule and layovers, and which ones Plantrip checks.",
  },
} as const satisfies Record<string, PublicPage>

export const GUIDES: readonly PublicPage[] = Object.values(GUIDE_PAGES)
export const PUBLIC_PAGES: readonly PublicPage[] = [HOME_PAGE, ...GUIDES]

export const PRODUCT_FEATURES = [
  "Day-by-day itineraries drafted by AI and edited by you",
  "AI suggestions looked up on Google Maps before they can join a plan",
  "Shared trips with owner, editor and viewer roles, votes and comments",
  "Expense tracking and splitting, with a list of who pays whom",
  "Visa, passport and flight checks before departure",
  "Offline reading of trips you have already opened",
] as const

export interface Faq {
  question: string
  answer: string
}

export const LANDING_FAQS: readonly Faq[] = [
  {
    question: "Is Plantrip free?",
    answer: `Yes. Plantrip is free to use and has no paid plan. Each account gets ${MONTHLY_AI_CREDITS} AI credits a month for drafting and chat. Planning by hand uses none.`,
  },
  {
    question: "How does Plantrip stop AI from making up places?",
    answer:
      "Every place the AI suggests is looked up on Google Maps before it can join your plan. If there is no match, the suggestion is dropped. The address and map position come from Google, not from the AI.",
  },
  {
    question: "Can AI plan my whole trip?",
    answer:
      "Yes. Plantrip writes a theme for each empty day, then drafts the days one at a time around your pace, budget level and interests. You review the drafts, and nothing joins the plan until you add it.",
  },
  {
    question: "Can I change the itinerary or plan without AI?",
    answer:
      "Yes to both. You can add, remove, reorder and retime any stop, move it to another day, or build the whole trip by hand. AI is optional.",
  },
  {
    question: "Can I plan a trip with friends?",
    answer:
      "Yes. Invite people as editors or viewers. Everyone on the trip can vote and comment on stops, editors can change the plan, and shared costs are split with a list of who pays whom.",
  },
  {
    question: "Does Plantrip book flights or hotels?",
    answer:
      "No. Plantrip does not sell or book travel. You book wherever you like, then save your flights, stays and other bookings with the trip.",
  },
  {
    question: "Does Plantrip check visas and passports?",
    answer:
      "It looks up visa rules for your passport in a public dataset and warns you if your passport expires within six months of the trip. Rules change, so confirm with the embassy or an official government site before you travel.",
  },
  {
    question: "Do I need to install an app?",
    answer:
      "No. Plantrip runs in the browser on phones and computers. You can add it to your home screen, and trips you have opened before stay readable offline.",
  },
  {
    question: "Who can see my trip?",
    answer:
      "Only you and the people you invite. If you create a share link, anyone with the link can see the days and places, but not your hotels, notes, costs or bookings. You can revoke the link at any time.",
  },
]
