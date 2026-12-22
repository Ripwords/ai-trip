# UX stage 4: every button everywhere

**Status:** approved in advance ("i want you to finish all the stages, keep going"). Calls made on the user's behalf are marked _(my call)_.
**Builds on:** stage 3, `feat/ux-stage-3`.

## Why

Stages 1 to 3 fixed the planner. The rest of the app still makes a traveler stop and work things out: the first screen shows map and statistics before today's trip, two tabs cover the same countries, the buttons come in about fifteen shapes, and failures often look like nothing happened. JJ asked for "every button meticulously planned with UX in mind".

**The rule for this stage:** every screen has one obvious next step, every button looks like what it does, and every tap has a visible result.

## Goals

1. One button component with five looks. A test stops hand-made ones coming back.
2. One main action per screen.
3. The first screen answers "what do I do now?": today's trip first, then the next one, then the rest.
4. Three tabs: Trips, Flights, Travels.
5. Every failed load says so and offers another try. Every change ends in something visible.
6. Nothing a person reads is under 14 px.

## Non-goals

- No change to the Boarding Pass colours, type or paper look.
- No new Undo for deleting a whole trip, day, booking or expense.
- No new data tables and no migration.
- The marketing page keeps its layout and artwork; it gets the button and the text floor only.

## Anti-goals

- A button that changes shape but loses a label, a shortcut, a loading state or a role check.
- Old links that stop working.
- A "today" card that names a different day from the trip page.

## Approaches

**A. One component, moved page by page, held by a test (picked).** `AppButton` owns size, shape, focus, loading and disabled. Each page moves in its own commit and is looked at in a browser. A test lists the few files allowed a raw `<button>` and why. Costs many small edits; each is easy to check and undo.

**B. Shared CSS classes (`btn btn-primary`).** Fewer edits. But loading, `type="button"`, labels for icon buttons and "disabled with a reason" stay hand-made, and those are where the bugs were.

**C. Bring in Nuxt UI.** Buttons, dialogs and toasts for free. It also brings its own theme over this one, and every dialog fixed in stages 1 to 3 would be redone. Too much risk for the gain.

## The button

`AppButton` renders a `<button type="button">`, or a link when given `to` or `href`.

| Look           | For                                        | Appearance            |
| -------------- | ------------------------------------------ | --------------------- |
| `primary`      | The one thing this screen or dialog is for | `bg-cta`, white text  |
| `secondary`    | A real alternative beside it               | Sand outline          |
| `quiet`        | Small or repeated actions                  | Text, tinted on hover |
| `danger`       | The confirming button in a delete dialog   | Filled red            |
| `quiet-danger` | Opens that dialog                          | Red text              |

- 44 px high at least, 14 px text at least, `rounded-full`, `focus-ring`. _(my call: the audit proposed `rounded-xl`, but stages 2 and 3 settled on pills across the planner. One shape matters more than which.)_
- `icon` with no text is a round 44 px button and **must** have `label`; the types enforce it.
- `loading` keeps the width, shows a spinner, sets `aria-busy` and ignores more taps. `loadingText` swaps the words ("Adding…").
- `disabled` is 50% opacity. Use it only when the reason is on screen.
- Sentence case, verb and noun: "Add flight". The same verb in the button, dialog and message. "Delete" destroys, "Remove" detaches, "Save" keeps.

**Not `AppButton`:** tabs, day chips, year chips, list options, menu rows, map controls, and cards that are one big tap target. They keep a raw `<button>` with `type`, 44 px and `focus-ring`. A selected one is tinted with `aria-pressed` or `aria-current`; only the day strip keeps its filled chip, because it is the page's main landmark. _(my call)_

## Screens

### Trips (`/dashboard`)

Order: **today**, **next trip or flight**, **your trips**, then travel stats and the year recap.

- **During a trip:** "Today in Penang · Day 3 of 5", the next stop with its time and place, and one button, "Open today". With no stops today: "Nothing planned today" and the same button. After the last timed stop: "Nothing else planned today".
- "Today" is the phone's date, through the same `useCalendarToday()` the trip page uses, so both screens always agree. A traveler's phone is on local time once they land. _(my call)_
- **Two trips at once:** the one that started later leads; the other is in the list, marked "Now".
- **Brand new:** one card, one button, "Plan a trip". No map, zeros, recap or second "New".
- Stats show only when at least one is above zero.
- "New trip" by the heading is the main button only when no today card is showing.
- The page and tab are called "Trips". The address stays `/dashboard`.

### Travels (`/travels`, new; replaces Explore and Travel history)

- Two views, **Map** and **History**, kept in the address (`?view=history`) so Back and links work.
- **Map:** the map or globe, with a searchable country list beside it (below it on a phone). Tapping a country in either opens the same panel.
- **Country panel:** visited / want to go first, then the visa answer for your passport with no extra tap, then "Get visa details" for the AI version.
- **History:** years, stats, countries, flights and recap, as today. Passport renewal moves to the top only when something is due.
- `/explore` and `/passport` redirect here, keeping their query.
- **The map needs a mouse or finger; the list does everything the map does.**

### Flights

- Adding: the server's own reason when it fails ("You've already added SQ638 on 28 Dec."), "SQ638 added" when it works, then back to the number field.
- Missing times or airports are left out. No "???" and no "--:--".
- "Delete SQ638 on 28 Dec?" names the flight.

### Trip picker

No trips: "No trips yet" with "Plan a trip" and no search box. Dates are read as calendar dates, not UTC times.

### Shared trip and invite

- A shared trip opens on today during the trip, otherwise on the first day with stops. No map for an empty day.
- Sign-in says why: "Sign in to copy this trip", "Sign in to join this trip". No trip name for signed-out visitors on an invite. _(my call: an invite link can be forwarded.)_
- A bad or used invite says so and gives one way on.

### Settings

Passports show as a list with one "Add passport" button and one form at a time. "Remove your Malaysia passport?" names it.

### Errors and shell

- `error.vue` in the app's look: "We can't find that page" and "Go to my trips" ("Go home" when signed out).
- "Skip to content" is the first tab stop.
- Messages pause while hovered or focused.
- Trips stays lit on `/trips/*`.
- Every dialog sits above the phone's tab bar, takes focus, and gives it back.
- The trip's own dialogs clear an open AI panel at 1280 px.

## When things go wrong

| What happens                                      | What the person sees                                                                      |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Trips, flights, countries or passports don't load | "Couldn't load your trips." and "Try again", in place of the list. Never the empty state. |
| Marking a country fails                           | "Couldn't save Japan. Please try again." The panel goes back to what is saved.            |
| The visa answer isn't known                       | "We don't have an answer for this passport yet." and "Get visa details"                   |
| No passport saved                                 | "Add your passport to see visa rules" with one link                                       |
| The session check fails                           | The last known name stays, with "Try again"                                               |
| Old link to `/explore` or `/passport`             | Travels opens on the right view                                                           |
| A stop has no time                                | Today shows the first timed stop still to come; with none timed, the first stop           |

## Proof

- Unit tests for the today card (midnight passing while open, two trips, no stops, no times, last day) and the redirects.
- A test that fails on any raw `<button>` outside the allowed list, on a raw button with no `type`, on `text-xs` or smaller, and on two primaries in one dialog.
- Every screen in a browser at 360 px and desktop, light and dark, and as a new user, a full account, a viewer, and with its load failing.
- Keyboard only: skip link, tabs, country list, panel, close, and focus going back.
- The README describes Trips and Travels in the same change.

## Left to the builder

File layout, how the country list is virtualised (if it needs to be), and the order pages move in.
