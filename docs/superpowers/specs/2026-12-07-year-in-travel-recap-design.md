# Year-in-travel recap — design

Date: 2026-12-07. Status: awaiting approval. Builder-check questions settled below under "Calls made".

## Why

Plantrip is opened mostly while planning. A recap of the year gives people a reason to come
back after their trips and, more importantly, something they want to post. Every shared
recap is an advert for Plantrip, so the shared output must look good where people share:
link previews in chats and social feeds, and Instagram stories.

## Goals

- A recap per calendar year for any year with travel, including the current one ("2026 so far").
- Private by default. Viewing your own recap never publishes anything.
- One action makes a public link. The page unfurls with a 1200×630 preview image.
- "Save image" downloads a 1080×1920 story image of the same recap.
- The owner can stop sharing; the public link then 404s.

## Non-goals

- Monthly or per-trip recaps. Animated or video recaps. Comparing years. Leaderboards.

## Anti-goals

- Exposing where someone lives or exactly when they were away. A public recap shows totals and
  countries only: no dates, no airports, no flight numbers, no hotel names, no trip names.
- A recap that changes after it was shared without the owner knowing (see Snapshot below).
- Thin or embarrassing cards: a year with nothing in it gets no recap entry point.

## What a recap contains

| Stat                  | Source                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trips                 | Plantrip trips the user owns or is an active **owner/editor** member of (viewers are followers, not travellers), not cancelled, overlapping the year, whose start date has passed                                                                                                                                                                                              |
| Countries, with flags | Union of: those trips' `countryCode`; arrival countries of the year's flown flights (`iata-country-map`), **excluding** the user's `user_profiles.nationality` country and **excluding layovers** (an arrival followed by the user's next departure from that same country within 24 hours); `visited_countries` rows with `visitedAt` in the year and `visitType = "visited"` |
| Flights               | Flown flights in the year (the `buildPassportHistory` rules: not cancelled, not in the future)                                                                                                                                                                                                                                                                                 |
| Distance              | `buildPassportHistory(...).totalDistanceKm` for the year, also expressed as "N× around the Earth" (40,075 km) when ≥ 0.5                                                                                                                                                                                                                                                       |
| Longest flight        | Distance only ("Longest flight: 9,350 km"), no route, because the route names airports                                                                                                                                                                                                                                                                                         |
| Days away             | Distinct nights inside counted trips that fall within the year **and before today**, so a current-year recap never claims nights not yet travelled                                                                                                                                                                                                                             |
| Display name          | The user's first name, editable before sharing, can be blank                                                                                                                                                                                                                                                                                                                   |

A year qualifies for a recap when it has at least one trip or one flown flight.

## Approaches considered

| Approach                                                                                        | Trade-off                                                                                                                                                                            | Verdict    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| **Server-rendered images with satori** (already a dependency via `@nuxtjs/seo` / nuxt-og-image) | Same template feeds the link preview and the story PNG, fonts are under our control, works for crawlers. Satori supports a CSS subset, so the card design is constrained to flexbox. | **Chosen** |
| Client-side DOM-to-canvas (html2canvas and similar)                                             | No link preview for crawlers at all, and fonts/emoji flags render inconsistently across browsers.                                                                                    | Rejected   |
| Page only, no image                                                                             | Cheapest, but Instagram stories need an image, and that is half of the reason to build it.                                                                                           | Rejected   |

### Snapshot vs live

**Chosen: snapshot.** Sharing stores the computed recap JSON with the link. The public page and
images read the snapshot only, never the user's live data. What someone shared is what stays
shared; editing a trip later does not quietly change a public page. Sharing the same year
again while the link is live replaces the snapshot and keeps the link. Stop sharing deletes
the row, so sharing after that issues a **new** link; a link someone withdrew never comes back.

## Design

- **Pure core**: `shared/utils/recap.ts` — `buildYearRecap(input, year, now): YearRecap`, fully
  unit-tested; reuses `buildPassportHistory` for flights and distance. `buildPassportHistory` and
  the airport-coordinate and country data it needs move from `app/` to `shared/` (a move, not a
  copy), with `passport.vue` and `PassportHero.vue` re-pointed.
- **Storage**: `recap_shares` table: `id`, `userId`, `year`, `token` (random, unique), `snapshot`
  jsonb (`YearRecap` plus display name), `createdAt`, `updatedAt`; unique on (`userId`, `year`).
- **Routes**:
  - `GET /api/recap/:year` (authed): live recap + share status for the owner.
  - `POST /api/recap/:year/share` (authed): body `{ displayName }`; create or refresh the snapshot, return URL.
  - `DELETE /api/recap/:year/share` (authed): stop sharing.
  - `GET /api/recap/shared/:token` (public): the snapshot, 404 when absent.
  - Images: `/r/:token` page's og image (1200×630) and `GET /api/recap/shared/:token/story.png` (1080×1920).
- **Pages**:
  - `/recap/:year` (authed): the recap, a Share panel (display name field, Share/Copy link/Stop
    sharing), and Save image. Save image works without sharing: it renders from the owner's live
    recap through an authed image route.
  - `/r/:token` (public, short URL for sharing): the snapshot recap, with a "Plan your next trip
    on Plantrip" call to action for signed-out visitors.
- **Entry points**: a "Your 2026 in travel" card at the top of Travel history when the selected
  year (or the current year, under All time) qualifies; a link on the dashboard in December and
  January.
- **Look**: the Boarding Pass theme — warm paper, espresso ink, tangerine accent — as a
  boarding-pass-shaped card. Large numbers, flags row, Plantrip wordmark and plantrip.my at the
  foot of every image.
- **Manual**: README › Features entry in the same change.

## Calls made (from the builder check)

1. Home country: flight arrivals into the user's passport country (`nationality`) don't count,
   otherwise every recap shows the home flag and gives away where the person lives. A trip set
   in that country still counts (a domestic holiday is real travel).
2. Layovers don't count as countries: an arrival followed by a departure from the same country
   within 24 hours is a connection.
3. Stop sharing deletes the link for good; sharing again makes a new one.
4. Trip viewers are followers, so viewer-role trips don't count. Owners and editors do.
5. "So far" recaps count nights only up to today.
6. `buildPassportHistory` moves to `shared/` so server and client use one copy.
7. Satori/og-image has never rendered in this project, so the first build task proves an image
   renders in `nuxt build` output before any card design work.

## Left to the builder

- Card layout details within the theme; number formatting per locale.
- Flag rendering in satori (emoji font vs. bundled flag SVGs) — whichever renders on Vercel.
- Caching headers for images (snapshots are immutable until re-shared; key the URL by `updatedAt`).
