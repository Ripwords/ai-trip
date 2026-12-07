# Calendar Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An opt-in, private iCal subscription URL per user carrying flights, stays and reservations.

**Architecture:** Pure functions in `server/lib/calendar-feed.ts` turn rows into events and events into
iCal text; thin Nitro routes load rows and call them. One `calendar_feeds` row per user holds a sha256
hash (lookup) and an encrypted copy (redisplay) of the token.

**Tech Stack:** Nuxt 4 / Nitro, Drizzle (Postgres), bun test, Vue SFC.

**Spec:** `docs/superpowers/specs/2026-12-07-calendar-feed-design.md`

## Global Constraints

- Off by default; nothing is served until the user enables it.
- Fixed points only: own flights, stays, reservations with a start. No activities, no day labels.
- Never emit confirmation numbers. Never emit another user's flights.
- Window: trips ending no earlier than 12 months ago; flights dated no earlier than 12 months ago.
- Skip reservations with `source = "stay"` and `status = "cancelled"`.
- UIDs: `flight-<id>@plantrip.my`, `stay-<id>@plantrip.my`, `reservation-<id>@plantrip.my`.
- No `window.confirm`; use `useConfirm()`. Readable text ≥ `text-sm`.

## Review Focus

1. Text with commas, semicolons, backslashes or newlines in names/notes: must be escaped, or calendars drop the event.
2. Long descriptions (> 75 octets, multi-byte chars): must fold without splitting a UTF-8 sequence.
3. Flight with no scheduled times (lookup failed): must be emitted as an all-day event on `flightDate`, not skipped or crash.
4. Reservation with start but no end: 1-hour default.
5. Reset: the old token must 404 straight after.

---

### Task 1: Event model and iCal serializer

**Files:** Create `server/lib/calendar-feed.ts`, Test `server/lib/calendar-feed.test.ts`

**Produces:**

- `type FeedEvent = { uid: string; title: string; location?: string; description?: string } & ({ kind: "timed"; start: Date; end: Date } | { kind: "allDay"; start: string; end: string })` (dates `YYYY-MM-DD`, end exclusive)
- `buildFeedEvents(input: { flights: FeedFlight[]; stays: FeedStay[]; reservations: FeedReservation[]; tripNames: Map<string, string> }): FeedEvent[]`
- `serializeICalendar(events: FeedEvent[], now: Date): string` — CRLF, `PRODID:-//Plantrip//Calendar feed//EN`, `X-WR-CALNAME:Plantrip`, `REFRESH-INTERVAL;VALUE=DURATION:PT1H`
- `generateFeedToken(): string` (32 random bytes, base64url), `hashFeedToken(token: string): string` (sha256 hex)

- [ ] Tests: escaping (`, ; \ \n`), folding at 75 octets without splitting a multi-byte char, all-day `VALUE=DATE`, UTC `Z` times, UID shapes, stay title includes trip name, flights without times become all-day, reservation default end +1h, stay-sourced and cancelled reservations skipped, no confirmation number field exists on `FeedReservation`.
- [ ] Run `bun test server/lib/calendar-feed.test.ts` → fails; implement; passes; commit.

### Task 2: Storage

**Files:** Create `server/db/schema/calendar-feeds.ts`, Modify `server/db/schema/index.ts`, generated migration under `server/db/migrations/`

- `calendarFeeds`: `id uuid pk`, `userId text unique → user.id cascade`, `tokenHash text unique not null`, `token encryptedText not null`, `createdAt`.
- [ ] `bunx drizzle-kit generate --name calendar_feeds` (generate only; never migrate locally against `.env`). Commit.

### Task 3: Routes

**Files:** Create `server/lib/calendar-feed-data.ts` (`loadFeedEvents(userId): Promise<FeedEvent[]>`), `server/api/user/calendar-feed.get.ts`, `.post.ts`, `.delete.ts`, `server/api/calendar/[token].get.ts`; Modify `nuxt.config.ts` routeRules (`/api/calendar/**` 60/min).

- GET returns `{ enabled: false } | { enabled: true, url: string }`; POST creates or replaces the token (reset) and returns the same shape; DELETE removes the row.
- Public route accepts `<token>.ics`, strips `.ics`, looks up by hash, 404 otherwise; `Content-Type: text/calendar; charset=utf-8`, `Cache-Control: private, max-age=300`.
- URL built from `getRequestURL(event).origin`.
- [ ] `bun test` and `bunx nuxt build` pass. Commit.

### Task 4: Settings UI and manual

**Files:** Create `app/components/CalendarFeedSettings.vue`; Modify `app/pages/settings.vue`, `README.md`

- Off: one sentence + "Turn on calendar feed". On: read-only URL field, Copy, "Add to Google Calendar" (`https://calendar.google.com/calendar/r?cid=<webcal url>`), Reset link and Turn off (both through `useConfirm`, destructive).
- [ ] Screenshot both states at 360 px and 1280 px in the built app. Commit and push.
