# UX Stage 4: Every Button Everywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One button across the app, one main action per screen, and a first screen that leads with today's trip.

**Architecture:** `AppButton.vue` owns look, size, focus, loading and link behaviour. Pure helpers in `app/utils` decide what each screen shows; pages only draw them. A source-reading test holds the button and text rules, with a list of unmoved files that shrinks to nothing by Task 11.

**Tech Stack:** Nuxt 4, Vue 3, Tailwind 4, bun test.

**Spec:** `docs/superpowers/specs/2026-12-22-ux-stage-4-every-button-design.md`

## Global Constraints

- Buttons: `min-h-11`, `text-sm` or larger, `rounded-full`, `focus-ring`, `type="button"` by default.
- `bg-cta` is only for a screen's or dialog's main action, and the selected chip in the day strip.
- Nothing a person reads is under 14 px. `text-xs` and `text-[≤13px]` are gone from `app/**/*.vue`.
- Sentence case. "Delete" destroys, "Remove" detaches, "Save" keeps. One ellipsis character. Say "AI credits".
- Theme rules: `bg-white` without breakpoint prefixes, no `dark:` on sand or terra, `bg-cta` under white text.
- No `window.confirm`. Dialogs use `useModalA11y` and sit above the phone's tab bar.
- App code imports shared files through `#shared/...`. No `any`. No new dependency. No migration.
- The marketing page keeps its layout.
- Each task: tests first, then 360 px and desktop in light and dark for each screen it touched.

## Review Focus

1. A button that lost its `@click`, `disabled`, role check, `aria-*` or submit type when it moved.
2. A double tap on a button that is loading, and a form submitted with Enter.
3. The today card at midnight, on the last day, with two trips at once, with no timed stops, and with every stop past.
4. `/explore` and `/passport` with a query, signed out, and after sign-in.
5. A failed load drawn as an empty state on any list.

---

### Task 1: AppButton and the rules that hold it

**Files:** Create `app/components/AppButton.vue`, `app/utils/button-class.ts`, `app/utils/button-class.test.ts`, `app/button-rules.test.ts`. Modify `ConfirmDialog.vue`, `UnsavedBar.vue`, `CopyTripModal.vue`.

**Produces:**

- `type ButtonLook = "primary" | "secondary" | "quiet" | "danger" | "quiet-danger"`
- `buttonClass(look: ButtonLook, opts?: { iconOnly?: boolean; block?: boolean }): string`
- `<AppButton look? type? to? href? icon? label? loading? loadingText? disabled? block?>`; default look `secondary`; exposes `focus()`.

- [ ] Tests: every look contains `min-h-11`, `rounded-full`, `text-sm`, `focus-ring`; only `primary` contains `bg-cta`; icon-only is `size-11` with no `px-`; `danger` is red-filled.
- [ ] `button-rules.test.ts`: for each `app/**/*.vue` not in `NOT_YET`, every raw `<button` has `type=` and `data-control` or sits in `RAW_ALLOWED` with a reason; no text under 14 px. A file in `NOT_YET` that already passes fails the test, so the list can only shrink.
- [ ] RED, build, GREEN, move the three dialogs, browser check, commit.

### Task 2: The shell

**Files:** `layouts/app.vue`, `layouts/default.vue`, `Nav/Mobile.vue`, `ToastHost.vue`, `composables/useToast.ts`, `composables/useModalA11y.ts`; create `app/error.vue`, `app/utils/nav-tabs.ts` + test.

**Produces:** `NAV_TABS: readonly { label: string; icon: string; to: string }[]`; `isTabActive(to: string, path: string): boolean`.

- [ ] Tests: `/trips/abc` and `/trips/new` light Trips; `/recap/2026` lights Travels; `/flights` lights only Flights; `/settings` lights none. Three tabs in order Trips, Flights, Travels.
- [ ] Tests: a toast's timer stops on `pause(id)` and continues with the time left on `resume(id)`.
- [ ] Skip link is the first focusable element and moves focus to `#main`. `error.vue`: 404 "We can't find that page", others "Something went wrong"; one button through `clearError({ redirect })`.
- [ ] Every `z-50` dialog moves to `z-[70]`; focus returns on unmount as well as on close.
- [ ] A failed session check keeps the last known name and offers "Try again".
- [ ] Commit. The Travels tab points at `/travels` in Task 4's commit; until then it points at `/passport`.

### Task 3: Trips leads with today

**Files:** create `app/utils/today-card.ts` + test, `app/components/TodayCard.vue`; modify `dashboard.vue`, `SkeletonDashboard.vue`, `dashboard.test.ts`.

**Produces:** `todayCard(trips: TodayTrip[], today: string, nowMinutes: number): TodayCard | null` where `TodayCard = { tripId: string; dayId: string; title: string; dayNumber: number; dayCount: number; next: { name: string; time: string | null; address: string | null } | null; note: "none-planned" | "all-done" | null; alsoNow: string[] }`.

- [ ] Tests: before, during and after a trip; first and last day; no stops gives `none-planned`; all timed stops past gives `all-done`; untimed stops give the first one with `time: null`; two trips, later start leads and the other is in `alsoNow`; a missing day row gives null; trips without dates are ignored.
- [ ] Test: the card recomputes when `useCalendarToday()` changes.
- [ ] Page order today, next, trips, stats, recap. New user gets one card and one "Plan a trip". A failed load gets "Couldn't load your trips." and "Try again", never "No trips yet".
- [ ] Commit.

### Task 4: Travels

**Files:** create `app/pages/travels.vue`, `app/components/CountryList.vue`, `app/components/TravelHistory.vue`, `app/utils/country-list.ts` + test; delete `pages/explore.vue`, `pages/passport.vue`; modify `nuxt.config.ts` (`routeRules` redirects), `auth-redirect.ts`, `recap/[year].vue`, `Nav`.

**Produces:** `countryRows(countries, visits, visas, query): CountryRow[]`, visited first, then want to go, then the rest by name; matching ignores accents and case.

- [ ] Tests: ordering; "cote" finds Côte d'Ivoire; no match gives []; `/explore` → `/travels`, `/passport` → `/travels?view=history`, other query kept; both old paths still require sign-in.
- [ ] View lives in the address; Back works. The list opens the same panel as the map.
- [ ] Confirm the audit's P0 (tap opens and closes the panel) is fixed on both map and globe.
- [ ] Failed loads and failed saves per the spec's table. Commit.

### Task 5: The country panel answers the visa question

**Files:** `CountryDetailPanel.vue`, `VisaChecker.vue`, `VisaBadge.vue`; create `app/utils/visa-answer.ts` + test.

**Produces:** `visaAnswer(input: { passport: string | null; destination: string; status?: { visaStatus: string; maxStayDays: number | null } }): { text: string; tone: "good" | "info" | "warn"; action: "add-passport" | "details" | null }`.

- [ ] Tests: no visa with and without a stay limit, visa needed, on arrival, unknown, own country, no passport.
- [ ] Media queries at `:73`, `:205`, `:311` get spaces round `and`; the sheet clears the tab bar and safe area; focus goes in and comes back. Commit.

### Task 6: Flights and the trip picker

**Files:** `flights.vue`, `AddFlightForm.vue`, `FlightCard.vue`, `ImportFlightyModal.vue`, `TripPickerModal.vue`, `LayoverCard.vue`, `SkeletonFlights.vue`; create `app/utils/flight-facts.ts` + test.

**Produces:** `flightFacts(flight): { route: string | null; times: string | null }`.

- [ ] Tests: no airport gives `route: null`; one known airport shows only that one; no "???" or "--:--" anywhere in `app`; a 409 shows the server's words; the picker's date is right west of UTC; no trips gives the empty state.
- [ ] Commit.

### Task 7: Settings

**Files:** `settings.vue`, `PassportManager.vue`, `PassportRenewalPanel.vue`, `CalendarFeedSettings.vue`, `NationalitySelector.vue`.

- [ ] Tests: list first; one form at a time; the delete dialog names the country; every failed change makes a message; a failed load offers "Try again". Commit.

### Task 8: Shared trip, sign-in and invite

**Files:** `shared/[token].vue`, `sign-in.vue`, `invite/[token].vue`, `oauth/consent.vue`, `auth/error.vue`; create `app/utils/first-day.ts` + test, `app/utils/sign-in-reason.ts` + test.

**Produces:** `openingDay(days, today: string): string | null`; `signInReason(redirect: string | null): string | null`.

- [ ] Tests: today during the trip, else first day with stops, else first day; reasons for a copy, an invite and nothing; an outside address gives no reason. An invite never names the trip to a signed-out visitor. Commit.

### Task 9: The planner's buttons

**Files:** `trips/[id].vue`, `trips/new.vue` and every component they draw that stages 2 and 3 built (day, stop, card, draft, generate, review, ideas, stay, notes, dock).

- [ ] Move each to `AppButton`, or mark it a control. Remove each from `NOT_YET`. Compare handlers before and after with a script that lists each button's attributes on both commits.
- [ ] Browser: the whole planner at both sizes, and the stage 3 scripts again. Commit in small groups.

### Task 10: The trip's other tabs

**Files:** `ExpenseTracker.vue`, `ReservationTracker.vue`, `ChecklistPanel.vue`, `TripOverview.vue`, `TripMembers.vue`, `TripSettingsSheet.vue`, `TripStats.vue`, `TripActivityLog.vue`, `TripNotesPanel.vue`, `ActivityComments.vue`, `PreTripBriefing.vue`, `TripOverviewMap.vue`.

- [ ] Same method. One primary per tab. No "Not set" tiles. Delete dialogs name the thing. The party-size limits in `TripSettingsSheet.vue` come from the shared constant. Commit.

### Task 11: The rest, and close the list

**Files:** `index.vue`, `recap/[year].vue`, `r/*`, `RecapCard.vue`, `PassportHero.vue`, `TripMap.vue`, `ScratchMap.vue`, `GlobeScratchMap.vue`, `FlightGlobe.vue` and whatever is left.

- [ ] `NOT_YET` is empty and is deleted from the test. "Share link" on the recap creates, copies and says "Link copied" in one tap. Commit.

### Task 12: Manual, checks, review, PR

- [ ] README: Trips, Travels, flights, shared trips.
- [ ] Browser at 360 px and desktop, light and dark: full account, new user, viewer, signed out, every load failing; keyboard only.
- [ ] Full suite, typecheck, `bun run build`, fresh review, one fix pass, push, PR on `feat/ux-stage-3`.
