# UX stage 1: repair and protect. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every button in scope works, AI cards show their real change, and no automatic action alters a stop the user set.

**Architecture:** Decisions live in small pure modules with tests (slotting, card description, review fixes, chat history). Routes and the trip page call them. A held delete is flushed by one `$fetch` hook, so no component can write to the trip while a delete is waiting.

**Tech Stack:** Nuxt 4, Vue, Drizzle, Vercel AI SDK, zod, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-22-ux-stage-1-repair-and-protect-design.md`

**Execution:** native, in the worktree, on `feat/ux-stage-1`. One independent review of the whole branch at the end. JJ asked for autonomous work, so there is no stop for plan review.

## Global Constraints

- No migration. No test hooks or local paths in source. Never write to production or deploy to verify.
- No `any`. Readable text at least 14 px. No native dialogs. Esc closes modals.
- Local browser checks use only the local audit database.
- README changes in the same branch. Conventional Commits with the repo's own git identity.

## Review Focus

1. A stop with a time but no duration still blocks its slot (treated as 60 minutes) in Fill.
2. A second change made while a delete is held sends the delete first (Task 6).
3. Undo clicked just as the 8 seconds end never half-deletes (Task 6).
4. A card for a day where some stops are gone lists them and applies the rest (Task 4).
5. Generate failing partway still offers Undo for what was added (Task 7).

---

### Task 1: Fill only adds

**Files:** Create `server/lib/fill-slots.ts`, `server/lib/fill-slots.test.ts`. Modify `server/api/trips/[id]/days/[dayId]/ai.post.ts`. Test the route beside the existing route tests.

**Produces:** `placeNewStops({ existing, candidates }): { placed: { key: number; startMinutes: number }[]; skipped: number[] }`. Route response gains `addedIds: string[]` and `skippedNames: string[]`.

- [ ] Failing unit tests: keeps a preferred free slot; moves up to 120 minutes to avoid a clash; skips when nothing nearby fits; an existing stop without a duration blocks 60 minutes; allows for travel; never places past midnight or before opening; two candidates never overlap.
- [ ] Failing route tests for `fill_gaps` on a day with stops: every existing row is identical afterwards even when the model returns updates; ids returned; one that doesn't fit is named; nothing fits gives a refund and "Nothing fits in {day}'s free time. No credit used."
- [ ] Implement. An empty day keeps the existing `computeSchedule` pass, since it has only new stops.

### Task 2: Undo exactly what was added

**Files:** Create `server/api/trips/[id]/activities/remove-added.post.ts` and its test.

**Produces:** `POST /api/trips/:id/activities/remove-added` with `{ activityIds: string[] }`, returning `{ removed: number }`.

- [ ] Failing tests: viewer gets 403; an id from another trip is never deleted; missing ids are ignored; a repeat call returns 0.
- [ ] Implement, recomputing segments for each affected day and logging once.

### Task 3: Drag saves order only

**Files:** Modify `reorder.put.ts`, `server/lib/day-reorder-routes.test.ts`, `DaySection.vue`.

**Produces:** body `{ activityIds, updateTimes?: boolean }`. Event `reordered: [dayId: string, outOfOrder: boolean]`.

- [ ] Failing tests: default leaves every `suggestedTime` unchanged; `updateTimes: true` recalculates with the trip's travel mode.
- [ ] Implement.

### Task 4: Cards show the real change

**Files:** Create `app/utils/proposal-card.ts` and test. Modify `server/lib/ai-tools.ts`, `server/lib/discuss-agent.ts`, `app/components/AiDock.vue`, `shared/utils/discuss-sse.ts`, the apply handlers in `[id].vue`.

**Produces:** `describeProposal(proposal, day, dayLabel): { headline; rows: { id?; name; detail; gone? }[]; note?; applyLabel; applicable: boolean }`. Tool input `activities: { id, name }[]`.

- [ ] Failing tests: one per row of the spec's card table; partly gone; all gone disables; a mismatched id and name is rejected with the real name.
- [ ] Implement. Summary renders only as "Why". Confirms name the stops and warn about comments, votes and linked expenses.

### Task 5: Chat keeps working

**Files:** Create `server/lib/discuss-history.ts` and test. Modify `discuss.post.ts` and the page's chat sender.

**Produces:** `prepareDiscussHistory(messages): { ok: true; messages } | { ok: false }`.

- [ ] Failing tests: 60 messages trimmed to 20; blocked latest message rejected; blocked older message dropped with its reply; result starts with a user turn.
- [ ] Implement. On an error before the stream opens, put the typed text back in the box.

### Task 6: Held delete

**Files:** Create `app/composables/useHeldDelete.ts` and test, `app/plugins/held-delete.client.ts`. Modify `[id].vue`.

**Produces:** `useHeldDelete()` with `hold({ tripId, activityId, onSettled, onError })`, `undo(activityId): boolean`, `flush(opts?): Promise<void>`, `heldIds`.

- [ ] Failing tests: nothing sent before 8 s; undo sends nothing; second hold sends the first; `flush` is idempotent; undo after sending returns false; failure restores the stop.
- [ ] Implement. The plugin flushes before any non-GET request to `/api/trips/`. Page leave and `pagehide` flush with `keepalive`.

### Task 7: Page wiring

**Files:** Create `app/utils/review-fix.ts` and test. Modify `ItineraryReviewPanel.vue`, `itinerary-review.ts` (`stayDayId`), `useGenerateFullItinerary.ts`, `[id].vue`.

- [ ] Failing tests: one per row of the spec's Review table; previous night's stay resolves to its own day; Generate collects `addedIds`, including after a partial failure.
- [ ] Implement review actions, Fill messages with Undo, the Generate bar, "Update times", and share with a separate copy step.

### Task 8: Taps and layers

**Files:** `ScratchMap.vue`, `CountryDetailPanel.vue`, `AiDock.vue`, activity menu component.

- [ ] Reproduce each at 360 px and desktop in the browser first. Drop and report any that do not reproduce.
- [ ] Fix, then recheck with `elementFromPoint`.

### Task 9: Prove it

- [ ] README updated. `bun test`, typecheck against baseline, `bun run check`, `nuxt build`.
- [ ] Use every button in scope in a real browser at 360 px and desktop, light and dark, including empty, failed and viewer states.
- [ ] Independent review of the branch. Fix what it finds.
