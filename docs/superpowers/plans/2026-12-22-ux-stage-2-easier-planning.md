# UX stage 2: easier planning, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execution method: native, continuous (user: "finish all the stages, keep going").

**Goal:** Make planning a trip by hand quick on a phone and on desktop.

**Architecture:** Decisions live in small tested utils (`app/utils`, `shared`) and one new server route; components stay thin. One Add sheet replaces inline search. The trip page keeps its state and gets a new itinerary layout.

**Tech stack:** Nuxt 4, Vue 3, Drizzle on Postgres, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-22-ux-stage-2-easier-planning-design.md`

## Global constraints

- Text at least 14 px, targets at least 44 px on everything touched. No native dialogs. Esc closes every sheet.
- Viewers see no editing controls.
- Change the trip only through `useVisibleTrip` (`editTrip`, `editDay`) or `refresh`.
- 30 stops a day at most. No migration. No new paid Google searches: 3 characters, 600 ms.
- README changes in the same branch. No `any`.

## Review focus

1. Two people move or add stops at once: caps hold and no stop is lost or duplicated.
2. A stop held for delete, or a day opened mid-move: Undo must not bring back or lose a stop.
3. A slow search reply arriving after a newer query: only the newest query's results show.
4. A stay in the middle of the trip that another hotel follows: the default run stops before it.
5. Trips of one day, a full target day (30), and a day whose stops have no times.

## Tasks

### Task 1: Same HTML on server and client

Done with the design commit: the open day is picked after mount. Check: `hyd.mjs` reports 0 (was 4).

### Task 2: Day facts

Files: create `app/utils/day-facts.ts`, test beside it.
Produces: `dayLabel(date): string` ("Mon 11 Jan"); `overlapsPrevious(stops, index, travelMinutes?): boolean`;
`daySummary(stops, travel): { text: string, overlaps: number }`.

- [ ] Tests: no stops gives "Nothing planned"; 1 stop is singular; "6 stops, 9:00 AM to 10:00 PM"; end time only from a known duration of the latest stop, else "from 9:00 AM"; "2 without a time"; untimed-only day; overlap counts travel; label does not shift by time zone.
- [ ] Red, implement, move `DaySection` onto `overlapsPrevious`, green, commit.

### Task 3: Move a stop to another day

Files: create `activities/[activityId]/move.post.ts`, `server/lib/stop-position.ts`, tests; modify `schemas.ts`.
Produces: `positionByTime(stops: {suggestedTime: string|null}[], time: string|null): number`;
`POST …/move { itineraryDayId, index? }` returns `{ fromDayId, fromIndex, toDayId }`.

- [ ] Tests: position by time, untimed last, untimed neighbours skipped; route keeps the row id and every field; renumbers both days; index honoured and clamped; 404 for another trip's day or stop; 403 path uses owner/editor; 400 at the cap with nothing changed; same day is a reorder; rows locked in id order.
- [ ] Red, implement, green, commit.

### Task 4: Card and editor

Files: `ActivityCard.vue`, `DaySection.vue`, `EditActivityModal.vue`, `app/utils/edit-activity.ts` + test, trip page.
Produces: card emits `editTime`, `move` (day id), `shift` (-1 or 1); editor `save` payload gains `itineraryDayId`; props `days`, `dayId`, `focusTime`.

- [ ] Tests on the util: form from a stop round-trips every field including `actualCost`; changed fields only; day change detected.
- [ ] Editor order, More details, tied labels, scroll, reset on open. "Saved" toast. Move toast with Undo. Commit.

### Task 5: Add sheet

Files: rewrite `AddActivityModal.vue`; `usePlaceSearch.ts` + test; delete `PlaceSearchInput` use in `IdeasBucket`; `addActivitySchema` gains `suggestedTime`, `estimatedDurationMinutes`.
Produces: `usePlaceSearch()` returns `{ query, results, status: "idle"|"searching"|"done"|"failed", retry }`.

- [ ] Tests: late reply ignored; failure gives `failed`; short query idle; schema accepts and stores time and duration; `ideaFromPlace` omits null fields and passes `createIdeaSchema`.
- [ ] Build the sheet, commit.

### Task 6: Stay

Files: `AccommodationSection.vue`, `app/utils/stay-nights.ts` + test.
Produces: `freeNights(days, dayId): string[]`, `replacedStays(days, dayIds, name): string[]`, `stayRun(days, dayId): string[]`.

- [ ] Tests: ends on last night; stops at another hotel; same hotel continues; one-day trip; departure day alone.
- [ ] Focus, default run, errors, scoped Remove with Undo, commit.

### Task 7: Saved ideas

Files: `IdeasBucket.vue`, `IdeaCard.vue`. Folded list, open day by default with dates, delete with Undo, move toast with Undo. Commit.

### Task 8: Day layout

Files: trip page, `DaySection.vue`, create `DayStrip.vue`, `DayHeading.vue`. Strip, heading, List/Map, sticky add, notes last and folded, empty trip and empty day. Commit.

### Task 9: Create form

Files: `app/pages/trips/new.vue`, `app/utils/new-trip.ts` + test. `firstMissing(form)`; folded preferences; press focuses the first missing field. Commit.

### Task 10: README, whole-suite check, browser pass (360 and 1280, light and dark, viewer, empty, failed), build, fresh review, one fix pass, PR stacked on stage 1.
