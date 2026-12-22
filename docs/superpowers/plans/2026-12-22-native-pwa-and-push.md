# Native feel and push notifications

**Goal:** Plantrip, added to a phone's home screen, behaves like an installed app and can notify people about invites, companions, trips, flights and passports.

**Not in scope:** an App Store build, notifications by the minute (Vercel Hobby runs crons once a day), and editing a trip while offline.

## Decisions

- "Passport resets" is read as passport expiry reminders. Sign-in is Google only, so there is no password to reset.
- **Permission is asked from a button, never on load.** iOS never asks twice. The button is in Settings › Notifications, and on one dismissible card on the dashboard once a trip is coming up.
- **Five kinds, all on once notifications are on:** trip invites, companions (joined, commented), trip reminders, flights, passport expiry. Preferences store what is _muted_, so a new kind starts on.
- **Nothing private on the lock screen.** No passport number, no email address, no booking reference.
- **At most once.** A reminder claims a row in `notification_log` before it is sent. A crash loses one reminder; it never repeats one.
- **One push the day before a trip.** If the first flight is that day too, it goes in the same notification.
- **Push is optional to run.** With no VAPID keys the Settings card is hidden and nothing is sent.
- **Endpoints come from the browser, and the server posts to them,** so only known push services over https are accepted.
- **The service worker replaces the kill-switch at the same URL.** It never precaches app code, which is what stranded browsers on old CSS before. It deletes every cache it does not own.
- **No forced reload on update.** The worker holds no app code, so there is nothing to reload for.

## Tasks

1. Tables `push_subscriptions`, `notification_preferences`, `notification_log` (migration 0054). Kinds in `shared/utils/notifications.ts`.
2. `server/lib/push.ts`: `notify(userIds, notification)`. Filters muted kinds, sends to every device, deletes a subscription on 404 or 410, never throws.
3. Routes under `/api/user/notifications`: read state, mute, subscribe, unsubscribe, send a test.
4. Events: invited, companion joined (link and sign-in paths), comment on a stop, passport milestone.
5. `server/lib/reminders.ts` and the daily `send-reminders` task: a week before, the day before, flight tomorrow.
6. Service worker: push, click, offline page.
7. Settings card, dashboard prompt, install steps for iPhone, unsubscribe on sign-out.
8. Native feel: the audit's findings, most serious first.
9. README, `.env.example`, full checks in a real browser, one fresh review.
