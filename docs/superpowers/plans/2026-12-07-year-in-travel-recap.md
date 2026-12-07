# Year-in-Travel Recap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private per-year travel recap with an opt-in public snapshot link, a 1200×630 link preview and a 1080×1920 story image.

**Architecture:** A pure `buildYearRecap` in `shared/` computes the recap; a satori + resvg renderer in
`server/lib/recap-image.tsx`-free plain-object form draws both images; `recap_shares` stores frozen
snapshots behind random tokens; two pages (`/recap/[year]` owner, `/r/[token]` public).

**Tech Stack:** Nuxt 4 / Nitro, Drizzle, satori 0.33, @resvg/resvg-js 2.6, country-flag-icons (MIT), DM Sans woff (OFL) in `server/assets/fonts`.

**Spec:** `docs/superpowers/specs/2026-12-07-year-in-travel-recap-design.md`

## Global Constraints

- Public output carries totals, country codes/names/flags and an optional display name only. No dates, airports, flight numbers, hotel or trip names.
- Countries: trip `countryCode` ∪ flight arrival countries (minus nationality, minus layovers < 24 h) ∪ `visited_countries` with `visitedAt` in year and `visitType = "visited"`.
- Trips: owned or active owner/editor membership; not cancelled; overlapping the year; started on or before today.
- Days away: distinct nights in counted trips, inside the year, before today.
- A year qualifies with ≥ 1 trip or ≥ 1 flown flight.
- Earth circumference 40,075 km; show laps when ≥ 0.5.
- Stop sharing deletes the row; re-sharing makes a new token. Re-sharing a live link keeps the token and replaces the snapshot.
- Readable text ≥ 14 px; no `window.confirm`; Boarding Pass palette.

## Review Focus

1. A trip spanning New Year (Dec 28 → Jan 4): nights split across both years, trip counts in both.
2. Flights with unknown airports (not in coordinate table): counted as flights, no distance, no country.
3. Display name with emoji or very long text: truncated to 40 chars, image still renders.
4. A year with only `visited_countries` rows: not a qualifying year (no trip, no flight).
5. Many countries (40+): flags wrap/limit with "+N more" instead of overflowing the image.

---

### Task 1: Move history helpers to `shared/`

`git mv` `app/data/countries.ts` → `shared/utils/countries.ts`, `app/utils/airport-coordinates.ts` → `shared/utils/airport-coordinates.ts`, `app/utils/passport-history.ts` (+ test) → `shared/utils/`. Re-point every importer. `bun test` green, `nuxt build` green. Commit `refactor:`.

### Task 2: `buildYearRecap`

`shared/utils/recap.ts`: `buildYearRecap(input: RecapInput, year: number, now: Date): YearRecap`, `qualifyingYears(input, now): number[]`.
`YearRecap = { year; partial: boolean; trips: number; countries: { code: string; name: string }[]; flights: number; distanceKm: number; earthLaps: number | null; longestFlightKm: number | null; daysAway: number }`.
Tests cover every Global Constraints rule and Review Focus 1, 2, 4. Commit.

### Task 3: Image renderer (prove first)

`server/lib/recap-image.ts`: `renderRecapImage(recap: YearRecap, opts: { format: "og" | "story"; displayName: string | null; fonts: RecapFonts }): Promise<Buffer>` (PNG). Test: PNG signature and IHDR width/height 1200×630 and 1080×1920; 60 countries render without throwing (Review Focus 5); long/emoji name (3). Then `nuxt build` and hit a temporary-free real route in Task 5 to prove resvg loads from `.output`. Commit.

### Task 4: Storage

`server/db/schema/recap-shares.ts`: `recapShares { id uuid; userId text → user cascade; year integer; token text unique; displayName text null; snapshot jsonb<YearRecap>; createdAt; updatedAt }`, unique (`userId`,`year`). `drizzle-kit generate --name recap_shares`. Commit.

### Task 5: Routes

`server/lib/recap-data.ts`: `loadRecapInput(userId): Promise<RecapInput>`.

- `GET /api/recap/[year]` → `{ recap: YearRecap; years: number[]; share: { url: string; displayName: string | null } | null }` (404 when year doesn't qualify).
- `POST /api/recap/[year]/share` body `{ displayName: string | null }` (≤ 40 chars) → `{ url }`.
- `DELETE /api/recap/[year]/share` → `{ ok: true }`.
- `GET /api/recap/[year]/story.png` (authed, live).
- `GET /api/recap/shared/[token]` → `{ recap; displayName }`; `/og.png`, `/story.png` from snapshot. `Cache-Control: public, max-age=300`.
  Verify against local Docker DB end to end. Commit.

### Task 6: Pages and entry points

`app/pages/recap/[year].vue` (owner), `app/pages/r/[token].vue` (public; `og:image` absolute to `/api/recap/shared/<token>/og.png`; signed-out CTA), recap card on `passport.vue`, dashboard link in Dec/Jan, README entry. Screenshot both pages at 360/1280, light and dark, brand-new user (no qualifying year: no card). Commit and push.
