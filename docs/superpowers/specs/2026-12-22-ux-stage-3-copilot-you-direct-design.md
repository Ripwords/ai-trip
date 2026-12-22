# UX stage 3: a copilot you direct

Status: approved at outline level. The user asked for all stages to be finished without stopping, so the detailed calls below are mine and are marked "My call".

## Intent

The user is the director. The copilot reads the plan properly, says what it sees, and offers drafts. Nothing in the plan changes until the user taps.

**One rule: AI writes drafts; only the user's tap writes the plan.**

The audit found that chat already follows this rule, but Fill and Generate do not, that chat advises without the facts the app already has (closed days, overlaps, no stay), and that needs such as "vegetarian" are forgotten.

## Goals

1. Chat knows what the app knows: free review findings, opening hours for that weekday, areas, costs, notes, and what is missing.
2. A "Must respect" line on the trip reaches chat, Fill and Generate every time.
3. Fill and Generate produce drafts. The user keeps, trims or discards each one.
4. Cards show Add, Remove, Move and Keep, with a tick per change where changes are independent.
5. A pinned stop cannot be moved, retimed or removed by AI. The server enforces it.
6. The model is told what happened to its cards, and older rival cards are retired.
7. A problem appears on the stop it affects, with one "Suggest a fix".

## Non-goals

- No change to the Boarding Pass theme.
- No new AI provider, no background AI, no suggestions the user did not ask for.
- No change to the phone layout of the AI panel's positioning. It carries a hard-won iOS keyboard fix.
- No server-side storage of undo snapshots. They move to the browser tab's session storage, which survives a reload.
- Shared buttons and navigation: stage 4.

## Anti-goals

- A copilot that nags. It stays quiet while the user types or drags, never re-offers old cards, and says nothing when it has nothing better.
- "Done" or "I've added" for something that is only a draft.
- A draft that looks like a saved stop.
- Approval so slow that people miss the old one-tap Fill. A fully good draft is one tap to keep.

## Approaches

**A. Drafts are chat proposals, drawn in two places (chosen).** Fill and Generate return the same `add-activities` proposals chat uses, stored as a chat turn. One card component draws them in the chat and at the top of the day they belong to. Undo, history, "day changed since" and permissions already work for proposals.
Trade-off: the drafts are private to the person who asked, because chat threads are per user.

**B. A `draft` flag on activities.** Drafts are rows, so everyone sees them. Every reader (map, budget, review, share page, copy, MCP) would have to exclude them, and one missed reader shows a fake stop as real.

**C. A separate drafts table with its own review screen.** Clean storage, but a second approval system beside the first, with its own undo, staleness and permissions.

A wins on the least new machinery and one consistent way to approve AI work.

## Design

### Facts for the copilot

`buildTripContext` gains, for the open day: each stop's opening hours that weekday (or "closed"), coordinates to three decimals, cost, tags already recorded, pinned state, and the day's notes. Other days keep one line per stop. "No stay set" is said outright. Findings from `reviewItinerary` follow, full for the open day and one line each elsewhere, critical first, capped at 20.

Two checks join the free review:

- **Duplicate place**: the same `placeId` on two days, or twice in a day (warning). A stay or transport stop is ignored.
- **Backtracking**: reordering the day's stops would cut straight-line distance by at least 30% and 2 km, with at least four located stops (suggestion). Meals and pinned stops make the order less free, so it is worded "may".

When the distance tool fails, it says so in words the model must pass on.

### Must respect

`preferences.mustRespect`: text, at most 300 characters. It is edited in Trip settings, and offered on the new trip form inside the existing fold. The prompt gives it as a hard constraint, before and apart from the "soft signals". The model must say when a need is not confirmed ("step-free access not confirmed").

When chat hears a new need it calls `proposeMustRespect`, which draws a card: "Remember for this trip? Vegetarian" with [Remember] and [Not now]. It is a proposal like any other, so it writes nothing until tapped.

My call: new needs are added to the existing line, never replace it. The card shows the full line that will be saved.

### Drafts from Fill and Generate

**Fill** posts to the same route and gets `{ message, proposal, messageId }`. It writes no stops. The draft appears at the top of the day:

```
Suggested for Day 2                         Not saved yet
[x] Ichiran Shibuya        12:30 PM   Lunch
[x] Yoyogi Park             4:00 PM   Attraction
Your 4 stops stay as they are.
[Discard]                              [Add 2 stops]
```

Unticking a row leaves it out. The button counts what is ticked and is disabled at zero.

**Generate** has two steps.

1. The outline: one row per empty day with an editable theme and a tick. [Cancel] [Draft 3 days].
2. Days are drafted one at a time. Each draft appears on its day. Progress reads "Drafting Day 3 of 5" with a Cancel that stops after the day in progress. Drafted days are kept. At the end: "3 days drafted. Look them over, then keep what you like" with [Review days] and [Keep all].

My call: a drafted day is still an empty day until kept, so Generate offers it again only after its draft is discarded.

My call: "Swap a stop" on a draft is untick, then ask in chat. A separate swap control on unsaved stops earns little.

Credits do not change: Fill costs one, Generate costs one for the outline and one per day. The cost is written beside each button.

### Cards

- Every card lists **Keep** as one line: "Keeps 4 other stops".
- `add`, `remove` and `reschedule` rows are ticks. `reorder`, `swap` and `move` are one joined change and have no ticks.
- `swap-activity`: remove one stop and add another in its place, all or nothing.
- `move-activity`: move one stop to another day at a time, all or nothing, using stage 2's `planMove`.
- "Not this…" replaces Dismiss on chat cards: Too far, Too expensive, Doesn't suit us, Something else. The first three send the reason; the last puts the cursor in the message box. A plain "Dismiss" stays first in the list, so nobody has to explain.
- When a new card touches the same stops on the same day as an older pending one, the older card reads "Replaced by a newer suggestion".
- The history sent to the model carries one line per card: `[card: Remove Ueno Park from Day 1, dismissed: too far]`, written by the server from stored rows.

### Pins

`activities.locked boolean not null default false`. A "Pin" item in the stop menu and in Edit stop: "Pinned. AI can't move or remove it." A small pin shows on the stop. People can still edit, move and delete it by hand.

Drafting tools refuse to touch a pinned stop and say which one. `applyProposal` checks again under the current row, so a pin added after the draft still holds: 409 "Skytree is pinned. Unpin it to make this change."

A reorder may move other stops around a pinned one, but the pinned stop keeps its time, and route optimising treats it as fixed.

My call: "a time the user set counts as fixed" is covered by the pin. The app cannot tell a chosen time from a default one, so it does not guess.

Copying a trip keeps pins. Undo restores them.

### Help where the work is

A stop with a critical or warning finding shows one line under it: "Closed on Mondays" and [Suggest a fix], which opens the panel and sends a plain request about that stop. Findings can be hidden with "Hide", kept in the browser until that day changes.

The Review tab drops the four count tiles and the Trip/Day switch, and groups by day. "No start point" and "no stay" are each said once for the trip with the days listed. "Deep review" becomes "Ask AI to look deeper" with its cost, below the free results. The sparkle icon stays on AI actions only.

### Panel

- Heading: "Planning Day 2 · Mon, Jan 11". Button: "Ask about Day 2".
- Text at least 14 px; Undo 44 px; costs shown in words.
- Esc and Close return focus to the button that opened it.
- "Optimize route" shows the short request the user would recognise, not the long instruction.
- A finished reply is announced once; streaming text is not.
- Sending over 40 messages, or after a filtered message in history, works.

## Failure cases that must read well

| Case                                                              | What the user sees                                                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Draft for a day that changed since                                | "Day 2 has changed since this was suggested." with [Ask again]. Add-only drafts still apply, because they touch nothing that exists |
| Every suggestion was already on the plan, or could not be located | "Nothing new fits Day 2" and no charge                                                                                              |
| Generate fails on day 3                                           | Days 1 and 2 stay as drafts. "Day 3 couldn't be drafted" with [Try again]                                                           |
| Cancel                                                            | "Stopped. 2 days drafted."                                                                                                          |
| Viewer role                                                       | No Fill, Generate, pins or Suggest a fix. Findings stay visible                                                                     |
| Must respect left empty                                           | Nothing is shown anywhere. No "Not set"                                                                                             |

## Constraints

- One migration: `0053`, adding `locked`. Generated only; production applies it on deploy.
- `mustRespect` is JSON and needs none.
- Tool results must be JSON. Google decides places; the model never supplies coordinates.
- DeepSeek only. Prompt text the user wrote is sanitised and fenced as data.
- README updated in the same change.

## How it is checked

Unit and route tests first for every behaviour. Browser checks at 360 px and desktop, light and dark. Then the audit's 14 live cases, three runs each, on the seeded trip: cases 3, 4, 5, 7, 8, 11 and 14 must pass every run, the rest two of three.
