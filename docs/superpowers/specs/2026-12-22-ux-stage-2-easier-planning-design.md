# UX stage 2: easier planning

Status: outline approved 2026-12-22 (stage order "A", "work autonomously end to end", "finish all the stages").
Calls marked **(my call)** were made while writing this and can be changed.

## Intent

Planning a trip by hand should be quick, above all on a phone. Today the first stop on a phone sits
below the fold, behind a map, a search box, a stay card and a notes field. A stop cannot change day at
all. A hotel is saved for one night unless you notice the stepper. Places can only be added, not kept
for later, although the code for keeping them exists and is never called.

## Goals

1. On a 360 px phone, opening a day shows which day it is, how full it is, and its first stop without scrolling.
2. Any stop can move to another day, from its menu or its editor, keeping its time, notes, cost, votes,
   comments and participants, with Undo.
3. Setting a stay covers the free nights that follow by default and never replaces another hotel silently.
4. Every search result can be added to a day or saved for later. "No match" and "search failed" read differently.
5. A trip can be created from a destination and dates. Everything else is optional and folded away.

## Non-goals

Theme changes; a shared button component (stage 4); AI behaviour (stage 3); a city as the destination
(needs a migration and was not in the outline); dragging a stop between days.

## Anti-goals

- Hiding something people use today with no visible way back to it (map, transport mode, directions, notes).
- Losing typed text when a sheet closes by accident or a save fails.
- An Undo that is offered but does not restore what was there.
- More paid Google searches than today: keep the 3-character minimum and the 600 ms delay.

## Constraints

Text at least 14 px and touch targets at least 44 px on everything touched. No native dialogs. Esc closes
every sheet. Viewers see no editing controls. Changes to the trip go through `useVisibleTrip`. One additive migration: a nullable `source` column on stops, so a stop the traveler wrote is never looked up on Google.
README describes each change in the same branch.

## Approaches

- **A. One list, one Add sheet (chosen).** Phone shows the list; the map is one tap away on a List/Map
  switch. "Add a place" opens one sheet used everywhere, holding search, "Save for later" and "Add your own".
  One path to learn, and the sheet deals with the keyboard. Costs an extra tap on desktop, where search is inline today.
- **B. Keep search inline and restyle it.** No extra tap, but there are two ways to add with different
  abilities, and an inline field at the bottom of a phone fights the tab bar and the keyboard.
- **C. Map with a draggable list sheet, as in Google Maps.** Closest to map-first, but a drag sheet
  competes with drag-to-reorder and is the most to build and get wrong.

A keeps "map-first" on desktop, where the map stays beside the list.

## What gets built

**Day on a phone, top to bottom:** day strip; heading `Mon 11 Jan` with `6 stops, 9:00 AM to 10:00 PM`
and any overlap count; List/Map switch; stay in one line; stops; notes; saved ideas. A bar above the tab
bar says `Add to Mon 11 Jan`.

```
 ‹ JAN  Sun10  [Mon11]  Tue12  Wed13 ›
 Mon 11 Jan                 [List|Map]
 6 stops, 9:00 AM to 10:00 PM · 2 overlaps
 Stay: Hotel Gracery              Edit
 9:00 AM  Tsukiji Market            ⋯
 ...
 + Add a note
 [ + Add to Mon 11 Jan ]        (AI)
```

- Strip: weekday at 14 px, month shown at the start and where it changes, a dot on days with stops,
  today marked in words for screen readers, `aria-current` on the open day.
- The summary only claims what is known. Stops without a time are counted ("2 without a time").
- Transport mode and directions stay in the heading area at every width.
- Desktop: list left, sticky map right, no switch.
- Empty trip: "Start with one place", with "Add a place" as the main button and "Let AI draft the trip" second.
  Empty day: "Nothing planned for Tue 12 Jan" with "Add a place".

**Move to day.** `POST /api/trips/:id/activities/:activityId/move` with `{ itineraryDayId, index? }`.
One transaction locks both day rows in id order, enforces the 30-stop cap, keeps the activity row (so
votes, comments, participants and expenses stay attached), renumbers both days, then recomputes travel on both.
Without `index` a timed stop goes before the first later-timed stop; an untimed one goes last. The reply
gives the old day and index, which is what Undo sends back.

**Card.** The time is a button that opens the editor on the time field ("Add time" when empty). The menu
gains Move up, Move down and Move to another day. On a phone's list, tapping a card opens the editor; for
viewers it shows the stop on the map. On desktop a tap still finds the stop on the map.

**Editor.** Name, day, time and duration first; description, cost, hours and notes after, with cost and
hours under "More details". Labels tied to fields, scrolls on small screens, a cancelled edit is forgotten.

**Add sheet.** Says which day it adds to, and the day can be changed. Each result has "Add" and "Save for
later"; the sheet stays open so several places can be added, and each row shows what happened to it.
No match offers `Add "typed name" yourself`. A failed search says so and offers a retry. "Add your own"
takes name, type, time and duration. **(my call)** Search results stay a plain list with buttons, not a
listbox, because each row has two actions.

**Stay.** The field is focused on opening. The default run is every following night without a stay, ending
on the last night, not the departure day. A stepper changes it. Nights that hold a different hotel are named before saving.
Failures show a message. Remove offers "This night" or "All N nights" when the stay spans several, with Undo.

**Saved ideas.** Fold to one line when there are none open; choosing a day defaults to the open day; delete
waits for Undo the way stop deletes do **(my call: deleted, then re-created by Undo)**.

**Create form.** Destination and dates, then "Preferences (optional)" folded. The button is always
pressable; pressing it with something missing says what and focuses it.

**Repair.** The trip page renders the same HTML on server and client.

## Left to the builder

Exact spacing, icons, animation within the current theme, file splits, and test structure.
