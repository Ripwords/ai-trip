# UX stage 1: repair and protect (design)

Date: 2026-12-22. Status: approved by JJ on 2026-12-22.

This is stage 1 of 4. JJ chose the order: 1 repair and protect, 2 easier planning, 3 a copilot you
direct, 4 every button everywhere. Each later stage gets its own design.

## Why

JJ asked for every button to be planned with UX in mind, for planning to be easier, and for an AI
that is "copilot not the main pilot", with the user as director. The audit found buttons that do
nothing, an AI card whose text named a different stop from the one it would remove, and actions that
rewrite times the user set. New features on top of that would not be trusted, so this comes first.

## Goals

- Every button in scope does what its label says, or says why it can't.
- An AI card shows the change it will make, taken from the change itself.
- Dragging and Fill never alter a time already on a stop.
- Deleting a stop, Fill and Generate can each be undone.

## Non-goals

- The new phone layout, "Move to day", saved places and a shorter create form (stage 2).
- Editing a card, ticking parts of it, the "Must respect" line, drafts for Fill and Generate, and
  pinned stops (stage 3).
- A shared button component, dashboard order and tab names (stage 4).
- Undo for deleting a whole trip, day, booking or expense. These keep their confirm step.
- Any change to the Boarding Pass theme.

## Anti-goals

- An Undo that brings a stop back without its comments, votes or linked expense, unless the user was
  told first.
- More confirm dialogs. Undo replaces them where it can.
- Silent partial results. If something was skipped, name it.

## Constraints

- No database migration.
- Tests first. No test hooks in the source tree. Mutation checks run in a throwaway worktree.
- README is the manual and changes in the same work.
- Project UI rules apply: text at least 14 px, no native dialogs, Esc closes modals.
- Checked in a real browser at phone and desktop sizes, light and dark, never by deploying.
- DeepSeek remains the only model provider.

## Approaches

JJ picked A as the order of work.

- **A. Repair, then planning, then copilot, then buttons (picked).** Fixes trust first. The visible
  redesign arrives later.
- **B and C.** Other orders of the same stages, offered and not picked.

Within stage 1, the choice that matters is how to undo a delete:

- **Hold the delete until Undo expires (my pick).** Comments, votes and expense links survive because
  nothing was deleted yet. The cost is handling page exits and other edits during the wait.
- **Delete, then restore.** This exists today, but re-inserts the stop with a new id, so comments and
  votes are lost.
- **Soft delete column.** Most robust, but needs a migration and a filter on every query.

## Design

### 1. Review "Fix" buttons

`handleReviewFix` in `app/pages/trips/[id].vue` only handles findings that carry an activity. The
label comes from `fixButtonLabel` in `ItineraryReviewPanel.vue`, separately. Replace both with one
mapping from finding to label and action, so they cannot disagree.

| Finding                             | Button                | Action                                               |
| ----------------------------------- | --------------------- | ---------------------------------------------------- |
| `missing-start-point`               | Set accommodation     | Go to that day in Itinerary and open the stay editor |
| `missing-accommodation-coordinates` | Set accommodation     | Go to the day that owns the stay and open its editor |
| `missing-lunch`, `missing-dinner`   | Add lunch, Add dinner | Open Add activity on that day                        |
| Any other finding with an activity  | Edit activity         | Open the first activity's editor                     |
| Anything else                       | Go to day             | Go to that day in Itinerary                          |

A day can start from the previous night's stay. When that stay is the one missing coordinates, the
finding must say which day owns it, so the button never invites a hotel for the wrong night.

A finding with no day and no activity gets no button. If the activity has since been deleted, go to
the day and refresh the review. Viewers without edit rights only get "Go to day".

### 2. Other broken buttons

- **Share.** Creating the link and copying it are separate steps. If copying fails, say "Link created,
  but your browser blocked copying" and show the link with a Copy button. Only a failed request says
  sharing failed. The later "Copy link" button also handles failure.
- **Explore map.** A tap is handled by both `handlePointerUp` and `handleTouchEnd` in `ScratchMap.vue`,
  so the panel opens then closes. Keep one tap path. Pinch and pan still work.
- **Country panel.** Correct the media query in `CountryDetailPanel.vue` (lines 73, 205, 311) to
  `[@media(min-width:640px)_and_(min-height:560px)]`, so desktop gets the side panel. On phones the
  visa button sits above the tab bar.
- **AI button.** It sits below every modal, hides while an editor is open, and does not cover the
  map zoom controls or the last stop's menu.
- **First stop's menu on a phone.** Every item must be reachable above the tab bar.

The visa button and the AI button covering the stay editor's Save were reported by an auditor and not
reproduced by me. Reproduce each first. If one does not reproduce, drop it and say so.

### 3. Dragging changes order only

`reorder.put.ts` currently recalculates every time after a drag. Now it saves order and travel
segments only. The recalculation stays behind an explicit request flag.

After a drag, if set times now run out of order, show "Order saved. Times are now out of order.
[Update times]". Otherwise show nothing. "Update times" runs the existing recalculation, passing the
trip's travel mode, then shows "Times updated. [Undo]" using the existing day undo.

### 4. Fill only adds

On the `fill_gaps` path the server ignores any update, removal or reorder the model returns. It does
not run the whole-day recalculation. Existing stops keep their time, duration and relative order. A
stop with no time stays without one.

New stops are placed around the timed stops, allowing for duration and travel. One may move to a
nearby free slot. If none fits, skip it. Placement is a pure function with its own tests. On an empty
day, new stops are only scheduled against each other.

Result messages:

- "Added 2 stops to Mon 11. [Undo]"
- "Added 2 stops. No room for Ueno Park. [Undo]"
- "Nothing fits in Mon 11's free time. No credit used." The credit is refunded.

Generate uses the same route for each empty day, so it gets the same protection. Other AI intents on
this route are unchanged.

### 5. Undo for Fill and Generate

The route returns the ids it inserted. Undo removes exactly those stops, in one request that checks
edit rights and that each id belongs to the trip. Ids already gone are ignored, so a retry is safe.
Other stops, including edits made meanwhile, are untouched.

After Generate, a bar stays at the top of the itinerary until the user chooses or leaves the page:

```
Added 14 stops across 4 days.          [Undo]  [Keep]
Undo removes these stops. Credits aren't returned.
```

If Generate stops partway, the bar covers what was added so far. Added ids are not stored with the
run, so after a reload and resume, the bar counts and undoes only stops added since the page opened. Undo also discards the run, so
Generate can start fresh. Undo removes an added stop even if someone edited it since.

### 6. Undo for deleting a stop

Drop the confirm dialog. The stop disappears at once with "Deleted Senso-ji. [Undo]" for 8 seconds.
The DELETE is sent when that ends.

- Undo cancels it. Nothing was deleted, so comments, votes and expense links are intact.
- The delete is sent at once if the user leaves the page or trip, or before any other change or AI
  request on that trip, so the server never works from a stop the user removed.
- On tab close it is sent as a keepalive request. If the browser drops it, the stop is still there on
  the next visit. That is the safe way to fail.
- Deleting a second stop sends the first delete and starts a new wait.
- A background refresh must not make the hidden stop reappear.
- If the delete fails, the stop returns with an error.

Other people on the trip see the stop until the delete is sent.

### 7. AI cards show the real change

A card's headline and list are built from its payload and the current day. The model's `summary`
appears only as "Why".

| Kind           | Headline                       | List                                                                                                                                              |
| -------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add            | Add 2 stops to Day 1           | Name and time of each                                                                                                                             |
| Remove         | Remove Ueno Park from Day 1    | Name and time of each                                                                                                                             |
| Reschedule     | Change 2 times on Day 1        | Name, old time to new time, and duration if it changes                                                                                            |
| Reorder        | Reorder Day 1                  | New order. "Times stay the same"                                                                                                                  |
| Optimize route | Reorder Day 1 and update times | New order, and new times when the payload has them. With an order but no times, "Times stay the same". With neither, "Times will be recalculated" |
| Stay           | Set stay for Day 1             | Old stay to new stay                                                                                                                              |

```
Remove Ueno Park from Day 1
  12:00  Ueno Park
Why  Makes room for lunch near Asakusa.
                      [Dismiss]  [Remove 1 stop]
```

**Stopping mismatches.** The remove tool takes id and name pairs. The server rejects a pair that does
not match, and tells the model the real name so it can correct itself. The prompt in
`discuss-agent.ts` must describe what the card now shows.

**Out-of-date cards.** Today's lock stays: after a chat is reloaded, a pending card whose day has
since changed can't be applied, and the user is told to ask again. The rule below covers cards that are
still live in the open page. If some stops are no longer on the day, list them as "No longer on this day" and
apply the rest. If none remain, disable Apply. The server's existing 409 stays as the last guard.

**Confirming.** Applying a removal still asks once, naming the stops. It warns if comments, votes
or a linked expense would be affected, because this path still uses the older restore. Groups list the stops for every card.
Apply labels state the effect, such as "Add 2 stops".

### 8. Chat keeps working

- The client sends the last 20 messages. The server trims a longer history instead of rejecting it.
- A blocked new message is still rejected. Blocked messages already in the history are dropped before
  the model sees them, so one cannot break every later turn. The check itself is not loosened.
- Running out of credits shows a plain sentence with the reset date if the server knows it. The typed
  message stays in the box.

## Done when

- Each fix has a test that failed first.
- Tests cover: Fill and drag leaving existing times identical, Undo removing only added stops, a held
  delete keeping its comments, and a remove card with a mismatched name being rejected.
- Each button here has been used in a browser at 360 px and desktop widths, including empty, failed
  and read-only states.
- `bun test` passes, typecheck adds no new errors, and `nuxt build` completes.
- README covers Generate, drag reordering, the `fill_gaps` intent, schedule rules and the API tables.

## Left to the builder

File and component boundaries, the reorder flag and undo route names, the slot search, final
wording within the meaning above, and the order of work.
