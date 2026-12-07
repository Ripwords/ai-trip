# Calendar feed — design

Date: 2026-12-07. Status: awaiting approval.

## Why

Plantrip is used mostly while planning. A calendar subscription keeps the trip's fixed
commitments in front of the user afterwards, in the app they already open every day, and
updates itself as the plan changes.

## Goals

- One private subscription URL per user, usable in Google Calendar, Apple Calendar and Outlook.
- Off by default. The user turns it on in Settings; nothing is published until then.
- Fixed points only:
  - **Flights**: the user's own flights, timed (departure to arrival).
  - **Stays**: one all-day event spanning check-in to check-out.
  - **Reservations**: restaurants, car rentals and other bookings that have a start time.
- Turn off and reset from Settings. Reset invalidates the old URL immediately.

## Non-goals

- Activities (lunch, museum slots). They reshuffle often and would make the calendar noisy and stale.
- Day-label events ("Day 3 — Kyoto").
- Writing back from the calendar, or pushing through the Google Calendar API.
- Per-trip feeds.

## Anti-goals

- Leaking anything beyond what the feed's owner can already see. A co-member's flights are
  user-scoped and must never appear; only the feed owner's own flights do.
- Confirmation numbers in the feed. The URL is a bearer secret that calendar providers store
  and fetch from their servers, so the feed carries names, times and places only.

## Approaches considered

| Approach                              | Trade-off                                                                                                        | Verdict    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------- |
| **Subscription `.ics` feed (webcal)** | Works in every calendar, auto-updates, no OAuth. Calendars refresh on their own schedule (Google can lag hours). | **Chosen** |
| Download a `.ics` per trip            | Simplest, but a snapshot: goes stale the moment the plan changes.                                                | Rejected   |
| Google Calendar API sync              | Instant updates, but Google-only, needs new OAuth scopes and verification.                                       | Rejected   |

## Design

- **Storage**: a `calendar_feeds` table, one row per user: `userId` (unique), `tokenHash`
  (sha256, for lookup), `token` (`encryptedText`, so Settings can show the URL again), `createdAt`.
  Turning off deletes the row; reset replaces the token.
- **Routes**:
  - `GET /api/calendar/:token.ics`: no session. Hash the token, look up the row, return
    `text/calendar`. 404 for unknown tokens. Rate limited like other public routes.
  - `GET/POST/DELETE /api/user/calendar-feed`: authed; read status/URL, enable or reset, disable.
- **Contents**: every trip the user is a member of (any role) that ends no earlier than
  12 months ago. Flights: the user's own, from 12 months ago onward, whether or not they are
  linked to a trip. Reservations whose `source` is `stay` are skipped because the stay already
  covers them, and cancelled reservations are skipped too.
- **Event identity**: stable `UID`s (`flight-<id>@plantrip.my` etc.) so edits update events in
  place, not duplicate them.
- **Times**: flights and reservations are instants, emitted in UTC. Stays are dates, emitted
  as `VALUE=DATE` all-day events (check-out is already exclusive, which is what iCal wants).
- **Settings UI**: a Calendar section: an off state with one "Turn on calendar feed" button;
  an on state with the URL, Copy, "Add to Google Calendar" / webcal link, Reset link, Turn off.
  Reset and Turn off confirm through the app's modal.
- **Manual**: README › Features gets a Calendar feed entry in the same change.

## Left to the builder

- Hand-rolled iCal serializer (escaping and 75-octet line folding, under unit test) versus a
  library. Lean hand-rolled: the format surface used here is small.
- Event title and description wording; reservation end time when none is stored (default 1 hour).
- Exact rate-limit numbers, matching the existing public-route config.
