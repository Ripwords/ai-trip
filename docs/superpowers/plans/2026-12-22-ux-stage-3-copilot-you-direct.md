# UX stage 3: a copilot you direct, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execution method: native, continuous (user: "finish all the stages, keep going").

**Goal:** AI reads the plan properly and offers drafts; only the user's tap changes the plan.

**Architecture:** Every AI change is a `Proposal` stored on a chat row. Fill and Generate return the same proposals chat does, marked `draft: true`, and the trip page draws those at the top of their day. Shared pure functions decide what a card says, what a tick leaves out and what a pin forbids; routes and components stay thin.

**Tech stack:** Nuxt 4, Vue 3, Drizzle on Postgres, Vercel AI SDK with DeepSeek, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-22-ux-stage-3-copilot-you-direct-design.md`

## Global constraints

- AI writes drafts; only the user's tap writes the plan.
- One migration, `0053`, adding `activities.locked`. Generated only, never applied to production.
- Must respect is at most 300 characters. Text the user wrote is sanitised and fenced as data.
- Google decides places. Tool results are JSON. DeepSeek only. Credits as today: Fill 1, outline 1, each drafted day 1.
- Text at least 14 px, targets at least 44 px on everything touched. No native dialogs. Esc closes.
- Viewers see findings but no Fill, Generate, pins or Suggest a fix.
- No change to how the AI panel is positioned on phones.
- README changes in the same branch. No `any`.

## Review focus

1. A stop is pinned, or a day edited, between a card being drawn and Add or Apply being tapped: the pin holds, and nothing the user did is lost.
2. The same draft is applied twice (double tap, two tabs): the stops appear once.
3. A long trip (40 days or more) is drafted: every draft survives the chat's row cap, and Clear says what it would discard.
4. A change half succeeds: a swap whose new place cannot be found leaves the old stop alone.
5. Must respect or a day note holds instructions to the model, or characters that close the fence.

## Tasks

### Task 1: Pins

Files: `server/db/schema/activities.ts`, migration `0053`, `server/lib/pins.ts` + test, `proposals.ts`, `ai-tools.ts`, activity `put.ts`, `restore.post.ts`, `day-content.ts`, `trip-copy.ts`, `useDayUndo.ts`, `edit-activity.ts`, `ActivityCard.vue`, `EditActivityModal.vue`, trip page.
Produces: `activities.locked: boolean`; `pinnedMessage(names: string[]): string`; `assertUnpinned(stops, ids): void` (409).

- [ ] Tests: `pinnedMessage(["Skytree"])` is "Skytree is pinned. Unpin it to make this change."; two names use "are pinned. Unpin them"; `applyProposal` remove, reschedule and swap on a pinned stop throw 409 and write nothing; reorder keeps a pinned stop's time; optimize without ids leaves a pinned stop's time and slots others around it; propose tools return an error naming the pinned stop; PUT accepts `locked`; restore and copy keep it.
- [ ] Red, generate the migration, implement, green.
- [ ] UI: "Pin" / "Unpin" in the stop menu and a switch in Edit stop with "AI can't move or remove it."; small pin beside the name. Commit.

### Task 2: Must respect

Files: `trips.ts`, `schemas.ts`, `ai.ts` (`formatPreferences`), `discuss-context.ts`, `discuss-agent.ts`, `TripSettingsSheet.vue`, `new.vue`, `new-trip.ts`, tests.
Produces: `TripPreferences.mustRespect?: string`; `buildMustRespectCtx(text?: string | null): string` in `server/lib/must-respect.ts`; `mergeMustRespect(current: string | undefined, added: string): string | null` in `shared/utils/must-respect.ts` (null when over 300 characters or already there).

- [ ] Tests: empty gives ""; text is fenced and cannot close the fence; it comes before and outside the soft signals; it is present when no other preference is set, in the outline, Fill and chat prompts; merge adds with "; ", ignores a repeat in any case.
- [ ] Red, implement, green. One field in Trip settings and the new trip fold, with a counter near the limit. Commit.

### Task 3: Facts and two new checks

Files: `itinerary-review.ts`, `discuss-context.ts`, `discuss.post.ts`, `ai-tools.ts`, tests.
Produces: codes `duplicate-place`, `backtracking`; `buildFindingsCtx(findings, focusDayId): string`; `DiscussContextTrip` activities gain `openingHours`, `lat`, `lng`, `costEstimate`, `tags`, `locked`; days gain `notes`.

- [ ] Tests: same `placeId` on two days or twice in one gives one warning naming both days, stays and transport ignored; backtracking needs 4 located stops, 30% and 2 km, and says "may"; the open day's line has that weekday's hours or "closed", coordinates to 3 decimals, cost and "pinned"; other days do not; "No stay set" is said; findings capped at 20, critical first; the distance tool's failure result says it could not check.
- [ ] Red, implement, green, commit.

### Task 4: Cards that keep, tick, swap, move and remember

Files: `shared/utils/discuss-sse.ts`, `shared/utils/proposal-rows.ts`, `proposals.ts`, `ai-tools.ts`, `proposal-card.ts`, `apply.post.ts`, `ProposalCard.vue` (new, out of `AiDock.vue`), trip page, tests.
Produces: kinds `swap-activity {activityId, activity}`, `move-activity {activityId, toDayId, suggestedTime}`, `remember {text}`; base field `draft?: boolean`; `proposalRowKeys(p): string[]` (empty when it has no ticks), `trimProposal(p, keep): Proposal | null`; apply body gains `keep?: string[]`; stored decision gains `kept`.

- [ ] Tests: trim keeps only ticked rows and returns null at zero; reorder, swap, move and remember have no keys; "Keeps 4 other stops", singular, and nothing when none are left; swap whose place is not found removes nothing; swap takes the old stop's position; move uses `planMove`, refuses a full day and a pinned stop; remember merges into the line as it is now; applying a proposal already recorded as applied returns 409 and writes nothing; the applied line counts what was kept.
- [ ] Red, implement, green. Commit.

### Task 5: Say why, retire rivals, tell the model

Files: `trip-chat.ts`, `proposals/state.post.ts`, `discuss-history.ts`, `discuss.post.ts`, `shared/utils/proposal-rivals.ts`, `ProposalCard.vue`, tests.
Produces: `DismissReason = "too far" | "too expensive" | "doesn't suit us"`; `rivalOf(older, newer): boolean`; `cardHistoryLines(proposals, states): string[]`.

- [ ] Tests: rivals share a day and a stop, or are both adds in the same hour from later turns, never from one reply; a rival card has no Apply; history lines read `[card: Remove Ueno Park from Day 1, dismissed: too far]`; the browser cannot forge them; an unknown reason is a 400.
- [ ] Red, implement, green. "Not this…" menu: Dismiss, Too far, Too expensive, Doesn't suit us, Something else. Commit.

### Task 6: Fill as a draft

Files: `ai.post.ts`, `server/lib/draft-stops.ts`, `trip-chat.ts`, `DayDraft.vue`, trip page, `useDayDrafts.ts`, tests.
Produces: Fill responds `{ message, proposal: Proposal | null, messageId: string | null }`; `latestDrafts(messages): Map<dayId, {proposal, messageId}>`.

- [ ] Tests: Fill inserts, updates and deletes no activity; it stores one assistant row with a `draft` proposal; nothing new gives `proposal: null` and a refund; a failed store refunds and is an error; an add-only draft is not superseded by later edits; Add on a changed day fits around the stops there now; applying twice adds once.
- [ ] Red, implement, green. Draft at the top of the day: "Suggested for Day 2", "Not saved yet", ticks, "Your 4 stops stay as they are.", Discard, "Add 2 stops". Commit.

### Task 7: Generate as an outline, then drafts

Files: `useGenerateFullItinerary.ts`, `generation-run.post.ts`, `GenerateSheet.vue`, `generation-plan.ts`, trip page, tests.
Produces: phases `idle | outline | drafting | done`; `start()`, `draft(rows)`, `cancel()`, `keepAll()`.

- [ ] Tests: unticked days are not drafted or charged; an edited theme reaches the prompt; cancel stops after the day in progress and keeps drafts; a failed day keeps the others and offers Try again; days with a waiting draft are not offered; Keep all applies each and reports what did not save; the final line reads "3 days drafted. Look them over, then keep what you like."
- [ ] Red, implement, green. Retire `GeneratedStopsBar` and its route if nothing else uses them. Commit.

### Task 8: Help on the stop, a calmer Review tab

Files: `app/utils/stop-findings.ts`, `ActivityCard.vue`, `DaySection.vue`, `ItineraryReviewPanel.vue`, trip page, sparkle icons in `VisaChecker.vue` and `CountryDetailPanel.vue`, tests.
Produces: `findingForStop(findings, stopId, hidden): Finding | null`; `groupFindings(findings): { trip, days }`; `fixRequest(finding): string`.

- [ ] Tests: worst finding wins; suggestions do not show on stops; hiding lasts until the day changes; no start point and no stay are each said once with their days.
- [ ] Red, implement, green, commit.

### Task 9: Panel

Files: `AiDock.vue`, trip page, `useDayUndo.ts`, `discuss-history.ts`, tests.

- [ ] Tests: undo snapshots survive a reload through `sessionStorage`, and a full or blocked store does not break Undo in the page; 45 messages and a filtered message in history both send.
- [ ] Heading "Planning Day 2 · Mon, Jan 11", button "Ask about Day 2", 14 px text, 44 px Undo, focus returns on Esc and Close, short request for Optimize route, one announcement per finished reply. Commit.

### Task 10: Manual, checks, eval, review, PR

- [ ] README: pins, Must respect, drafts, cards, Review tab.
- [ ] Browser at 360 px and desktop, light and dark; viewer; new user; failures from the spec's table.
- [ ] The audit's 14 cases, three runs each. Cases 3, 4, 5, 7, 8, 11 and 14 pass every run, the rest two of three.
- [ ] Full suite, typecheck, `bun run build`, fresh review, one fix pass, push, PR on `feat/ux-stage-2`.
