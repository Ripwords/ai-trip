<p align="center">
  <img src=".github/assets/banner.png" alt="Plantrip — structured AI itineraries where every place is verified against Google Maps" width="100%" />
</p>

<h1 align="center">Plantrip</h1>

<p align="center">
  <strong>An AI travel planner that builds structured, editable itineraries — where every place is verified against Google Maps instead of invented by a language model.</strong>
</p>

<p align="center">
  <a href="https://www.plantrip.my"><img alt="Live demo" src="https://img.shields.io/badge/demo-plantrip.my-d44425?style=flat-square" /></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-3d3328?style=flat-square" /></a>
  <img alt="Nuxt 4" src="https://img.shields.io/badge/Nuxt-4-00DC82?style=flat-square&logo=nuxtdotjs&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Bun" src="https://img.shields.io/badge/Bun-runtime-000000?style=flat-square&logo=bun&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/Postgres-Drizzle-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
  <a href="https://vercel.com"><img alt="Deployed on Vercel" src="https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white" /></a>
</p>

<p align="center">
  <a href="#why-this-exists">Why</a> ·
  <a href="#features">Features</a> ·
  <a href="#tech-stack">Tech Stack</a> ·
  <a href="#getting-started">Getting Started</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#ai-pipeline">AI Pipeline</a> ·
  <a href="#api-reference">API Reference</a> ·
  <a href="#security">Security</a>
</p>

---

## Why this exists

Ask a chatbot to plan a trip and it will happily invent a restaurant that closed in 2019, put a museum on the wrong side of the city, and schedule two hours of walking between lunch and a 14:00 reservation. The output looks great and falls apart the moment you try to use it.

Plantrip inverts that. The model is only allowed to **propose candidates**; everything a traveller actually sees is resolved through Google Places first:

```
User prompt → sanitize → classify intent → generate candidates
            → resolve via Google Places → enrich (lat/lng, hours, rating)
            → schedule against real travel times → persist as structured JSON
```

The result is a **JSON-driven itinerary** you can drag, edit, split costs on, and share — not a wall of chat text. Every activity carries a real `place_id`, real coordinates, and real opening hours.

**Live at [plantrip.my](https://www.plantrip.my).**

## Features

### Trip planning

- **Quick start** — pick a country and dates, then press **Create trip**. Name, budget, pace, travellers, currency and travel style are folded under **Preferences (optional)** and can be set later. If something is missing, the form says what and takes you to it
- **Intent-based AI planning** — natural language commands are classified into structured operations (add, remove, modify, reschedule, optimize, fill gaps, accommodation) rather than free-form chat
- **Google Maps enrichment** — every activity carries verified coordinates, ratings, price level, and opening hours. Place photos are switched off to avoid Google Places Photo billing; activities show a placeholder icon instead
- **Ask about a day** — **Ask about Day 2** opens the AI panel on the day you are viewing (**Ask** on a phone). It answers questions and puts changes on cards. Nothing in your plan changes until you press the button on a card. **Think harder** costs 3 AI credits instead of 1. If the AI has no card to back up what it says, a line under the reply tells you nothing has changed
- **Must respect** — a line in the trip's settings, also under **Preferences** when creating a trip, for things every suggestion has to follow, such as "Vegetarian, no stairs, kids in bed by 8". Say one in the chat and the AI offers a **Remember for this trip?** card. When the AI can't confirm that a place fits, it says so
- **Pin a stop** — **Pin** in a stop's ⋯ menu keeps the AI from moving, retiming, replacing or removing it. You can still change it yourself. **Unpin** is in the same menu
- **Exact proposal cards** — each AI suggestion lists the stops, times or stay it will change, checked against the day as it is now. Stops that have since left the day are marked and skipped, and removing stops warns when comments, votes or linked expenses would be lost. Untick the lines you don't want before applying. **Not this…** dismisses a card and can take a reason (too far, too expensive, doesn't suit us), which the AI uses for its next idea. When it makes a better version of a card you haven't applied, the older one is marked as replaced
- **Trip-level generation** — **Let AI draft the trip** (beside **Add a place** on an empty itinerary) or **Generate whole trip** in the AI panel works in two steps. First it writes an outline: a theme for each empty day, which you can reword or untick (1 AI credit). Then **Draft 3 days** drafts the ticked days one at a time (1 credit each; the cost is shown beside the button). **Cancel** stops after the day in progress and keeps what is drafted. Drafts are not part of the plan until you add them: **Review days** steps through them, **Keep all** adds them together with one **Undo all**, and **Try again** redoes a day that failed. Days waiting on a draft have a ring in the day strip. Viewers don't see any of this
- **Fill the gaps** — suggests stops for the open times of one day as a draft on that day. Untick what you don't want, then **Add** or **Discard**; both can be undone, and undoing **Add** puts the draft back on the day so you can change your ticks. Drafts waiting for an answer stay however long the chat gets, and **Clear** says how many days would lose theirs. A fill where nothing fits uses no credit. Places already in the trip, and places that regular opening hours show closed that weekday, are left out. Public holidays are not checked
- **Itinerary review** — the plan is checked for timing, travel, opening hours, meals and missing details each time it changes, for free. A stop with a problem says so in one line underneath, such as "Closed on Mondays". **Suggest a fix** opens the AI panel and asks about that stop (1 AI credit); **Hide** puts the line away on this device until that day changes. The **Review** tab lists everything by day, with a missing or unmapped stay said once for the whole trip. Each finding's button does the fix it names: opens the stay editor on the right day, opens **Add a place**, opens the stop to edit, or goes to the day. Below the free results, **Ask AI to look deeper** (1 AI credit) comments on pace, routes and interests, and says when the plan has changed since. Viewers see the same findings without the buttons that change the plan
- **Day view** — the strip at the top shows every day by weekday and date under its month, with a dot on days that have stops. Under it are the day's stop count, hours and overlaps. Once a day has two stops, the travel mode used between them and **Directions**, which opens the whole day in Google Maps, sit there too. On a phone, **List** and **Map** switch between the plan and the map; tapping a marker returns to that stop in the list. On a wide screen the two sit side by side. **Add to** the day sits below the stops, and on a phone it floats at the bottom so it stays in reach; **Add a note** is below the stops too. A stop is marked red when it starts before your flight lands or ends too late to board, and amber when it is only close: under about 1 hour 15 minutes after landing, or under 3 hours before leaving. Viewers see the same day without the editing controls
- **Add a place** — search by name and add a result to the day in one press, or **Save for later** to keep it off the plan for now. If it isn't on Google Maps, **Add your own stop** takes a name, type, start time and length. Tapping outside a form, or pressing Esc, asks before discarding what you typed
- **Edit a stop** — press its time to change just the time, or **Edit** in its ⋯ menu for everything. On a phone, tapping the stop opens the same form. **Move up** and **Move down** in the ⋯ menu change the order without dragging
- **Move to another day** — in a stop's ⋯ menu, and as the day choice when editing a stop. Comments, votes and linked expenses go with it, and the message offers **Undo**
- **Drag-and-drop reordering** — dragging a stop saves the new order and leaves your times alone. If the times end up out of order, the message offers **Update times**, which can be undone
- **Undo for AI changes** — an applied suggestion can be undone from its card, even after a reload, in the tab where you applied it. If the day has changed since, Undo is refused with a message so your later edits stay
- **Undo for deleting a stop** — a deleted stop leaves the plan at once and can be brought back for 8 seconds with its comments, votes and expense links intact. The delete is sent when that ends, when you leave the page, or before your next change to the trip
- **Route optimization** — reorder a day to minimize travel using the Distance Matrix API
- **Saved for later** — places you save while searching wait in one folded line on the trip. Open it to add a place to the day you're viewing, or pick another day. Adding and deleting both offer **Undo**.
- **Stays** — each day shows where you sleep that night. Press **Set stay** and pick a hotel: it covers every night from that day until the next one that already has a stay, leaving out the day you go home, and − and + change the number. **Edit** opens the whole stay, so you can shorten it, change hotel or remove one night or all of them. If a longer stay would replace another hotel, the form names it before you save. Every change offers **Undo**

### Collaboration

- **Team trips** — invite members as owner, editor, or viewer, enforced on every request; if an invite email cannot be sent, the invite link is shown to copy and share by hand. Someone who opens an invite signed out is asked to sign in first, then goes straight to the trip, and the link keeps working for them afterwards. If they are signed in with a different email, **Use another account** lets them switch. A used, withdrawn or expired invite says so. Viewers see notes, checklists, expenses, and bookings read-only
- **Activity voting** — +1 / −1 on each activity, shown on group trips (more than one member); viewers can vote too
- **Inline comments** — a **Comments** button under each activity on group trips opens its thread; viewers can comment too
- **Participant tracking** — mark who is attending what, from **Assign people** in an activity card's actions menu (the ⋯ button, which also holds Edit and Delete)
- **Audit trail** — every trip mutation logged with actor, action, and metadata
- **Shareable links** — the owner opens the share button on a trip and picks **Share for 30 days** or **Share until I revoke it**; the link is copied to the clipboard. If the browser blocks copying, the share menu shows the link to copy by hand. The share menu shows when a 30-day link expires (or that it lasts until revoked), and once a link lapses the trip shows as not shared so the owner can create a fresh one. The shared page at `/shared/<token>` shows days and places only, never hotels, notes, costs or bookings. It opens on today while the trip is running, otherwise on the first day with something planned, and leaves the map out on a day with no places to show. Shared trip and recap pages carry `noindex`, so they are reachable by link only and never appear in search results
- **Copy a shared trip** — anyone with a live share link can press **Copy this trip** (signed-out visitors sign in first and return to the page) and pick their first day. They get their own editable trip with every day and place shifted to start on that date. Notes, real spend, cost estimates, hotels, bookings, members and expenses stay with the original. The copy says "Copied from a shared trip" under its title and never names the owner; copies count toward the 50-trip limit

### Travel documents

- **Passport manager** — AES-256-GCM encrypted at rest, with expiry and recommended-renewal dates. Under Settings › Passports, **Add passport** opens the form; each saved passport has **Edit**, **Make default** (the one visa rules use) and **Remove**
- **Visa checker** — opening a country on Travels says straight away whether your passport needs a visa and for how long you can stay. **Get visa details** adds requirements, cost and processing time, written by AI from a web search
- **Flight tracking** — add a flight by number and date on the Flights page, or on a trip's Flights tab to link it to that trip; a flight number that flies several legs (AK179 is KIX → TPE → KUL) asks which leg you are on, suggesting the one that continues from your previous flight and noting which flight it lines up with; **Add to trip** puts the trip the flight falls in first, and offers past trips only for past flights; past flights are folded under **Past flights**; AeroDataBox integration with scheduled and actual times kept apart, status, gate and actual times that refresh on their own from 48h before departure until the flight has landed, departure and arrival times shown in each airport's local time (the zone the airline reports, else a built-in airport table, else your browser's), each trip day's stay card lists the flight you land on and the one you leave on that day in time order (the flight home shows only its departure), layovers measured booked versus real, gate-to-gate block time and delays on flights that have flown, Flighty CSV import that says what is new, already added or unreadable before anything is saved
- **Reservations** — hotels, restaurants, car rentals, and other bookings with encrypted confirmation numbers. Setting a stay adds its booking for you. Removing the stay removes that booking too, unless you added details to it, in which case it stays in Bookings. Flights are not a booking type: add them through Flight tracking (older flight bookings still show and stay editable)
- **Packing checklists** — reusable templates with categories; delete your own templates from the Load template picker

### Money

- **Expense tracking** — trip-wide, optionally linked to an activity. Filters (category, payer, sort, dates) sit behind a **Filter** button until a trip has more than 10 expenses; **Add expense** opens the form and **Set budget** or **Edit budget** changes the trip's budget. A folded **Breakdown** section holds the per-currency totals and planned-vs-actual by activity
- **Custom splits** — who paid, who owes
- **Receipt attachments** — bounded uploads behind a pluggable storage interface
- **Currency conversion** — live exchange rates
- **CSV export** — for reporting or reimbursement

### Visualizations

- **Interactive maps** — day-by-day route rendering
- **3D globe** — visited countries and flight paths (Three.js via TresJS)
- **Scratch map** — travel history with layover-aware country detection
- **Travels** — one page with two views, **Map** and **History**. The view is in the address (`/travels` and `/travels?view=history`), so Back and shared links work. The old `/explore` and `/passport` addresses open the matching view
- **Map view** — pick a country on the map, on the globe or in the searchable list beside it (below it on phones) to mark it visited, want to go or layover, and to see its visa rules. The list starts with the countries you have marked, finds names typed without accents, and does everything the map does. **Visa rules for** picks the passport the rules are read from; without one, the page links to Settings to add it. The country opens as a side panel on desktop and a bottom sheet on phones
- **History view** — flights, distance, countries and your year in travel, filterable by year: the six most recent years as chips, older years under More years. Passports are listed at the bottom, and move to the top when one is due for renewal
- **Year in travel** — a recap of any year with a trip or a flown flight, opened from the **Your <year> in travel** card in the History view of Travels (and a link at the foot of Trips in December and January). It counts trips you own or edit (not ones you only view), countries, flights, km flown, days away, laps of the Earth and your longest flight. Countries come from those trips, from flights that land abroad (not your passport country, and not connections where you leave again within 24 hours), and from countries marked visited with a date in that year. The current year shows as "so far" and counts nights only up to today. **Save image** downloads a 1080×1920 story picture without sharing anything. **Share link** publishes a frozen copy at `/r/<token>` with a link-preview image and copies the link; it shows totals, flags and the name you choose, never dates, airports or trip names. **Update shared recap** refreshes the copy behind the same link; **Stop sharing** deletes it, and sharing again gives a new link
- **Trips** — the first page after sign-in. During a trip it opens with **Today in …**: the day number, the next stop and its time, and **Open today**. Below it come the next trip with anything still to sort out, then all your trips. The first six show; **Show all** lists the rest, and search appears once you have more than six. Only a trip's owner can delete it from here

### Navigation and settings

- **Main navigation** — the desktop header and the mobile tab bar carry the same sections: Trips, Flights and Travels (the countries map and your travel history). "Passport" refers only to identity documents, kept under Settings › Passports; the visa selector on Travels is labelled Visa rules for
- **Calendar feed** — off until you choose **Turn on calendar feed** under Settings › Calendar. It gives you a private subscription link for Google Calendar (**Add to Google Calendar**), Apple Calendar or Outlook (**Apple or Outlook**, or paste the copied link). The feed carries your own flights, each hotel stay as one all-day event, and bookings that have a start time. It covers trips you own or belong to from the past 12 months onward. It leaves out activities, cancelled bookings, other members' flights and confirmation numbers. **Reset link** replaces the link and the old one stops working at once. **Turn off** removes it. Calendar apps decide how often they re-check the link: Google can take several hours to show a change
- **Theme** — set Light, Dark, or System under Settings › Theme; it is the only theme control once you are signed in (the public pages keep a quick toggle in their header)

### Progressive Web App

- **Install** — on Android and desktop Chrome or Edge, choose **Install** under Settings. On iPhone and iPad, tap **Share**, then **Add to Home Screen**
- **Notifications** — off until you choose **Turn on notifications** under Settings › Notifications, once per device. On iPhone and iPad they only work after Plantrip is added to the Home Screen and opened from there. Each kind has its own switch, which applies to your account on every device: trip invites, travel companions (someone joins, or comments on a stop), trip reminders (a week before and the day before), flights (the day before) and passport expiry (6, 3 and 1 month before). Reminders go out once a day
- **Offline** — trips, flights and travels you have opened before stay readable without a connection, with a bar saying you're offline. Changes need a connection. Signing out removes the saved copies
- **App gestures** — Back, or a swipe down on the handle, closes an open sheet before leaving the page. Tapping the tab you are already on scrolls to the top
- **Send link** — on phones, sharing a trip opens the phone's own share menu

## Tech Stack

| Layer          | Technology                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------- |
| **Framework**  | [Nuxt 4](https://nuxt.com) (Vue 3, Nitro server)                                                  |
| **Language**   | TypeScript (strict; no `any`)                                                                     |
| **Auth**       | [BetterAuth](https://better-auth.com) — Google OAuth, session management                          |
| **Database**   | [Drizzle ORM](https://orm.drizzle.team) + [Neon PostgreSQL](https://neon.tech)                    |
| **AI**         | [Vercel AI SDK](https://sdk.vercel.ai) calling [DeepSeek](https://deepseek.com) V4 Flash          |
| **Web search** | [Tavily](https://tavily.com) for research, chat, visa and layover grounding                       |
| **Maps**       | [Google Maps Platform](https://developers.google.com/maps) — Places, Distance Matrix, Geocoding   |
| **3D**         | [TresJS](https://tresjs.org) (Three.js for Vue)                                                   |
| **Cache / KV** | [Upstash Redis](https://upstash.com) as the Nitro storage driver                                  |
| **Email**      | [Resend](https://resend.com)                                                                      |
| **Flights**    | [AeroDataBox](https://rapidapi.com/aedbx-aedbx/api/aerodatabox) via RapidAPI                      |
| **Styling**    | [Tailwind CSS 4](https://tailwindcss.com) with a custom sand/terra design system                  |
| **Validation** | [Zod 4](https://zod.dev)                                                                          |
| **Tooling**    | [oxlint](https://oxc.rs) + [oxfmt](https://oxc.rs), [Bun](https://bun.sh) runtime and test runner |
| **Deployment** | [Vercel](https://vercel.com)                                                                      |

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) v1.0+
- A PostgreSQL database — [Neon](https://neon.tech) in production, or the bundled Docker Compose setup locally
- A Google Cloud project with **Places API (New)**, **Distance Matrix API**, **Geocoding API**, and OAuth 2.0 credentials
- A [DeepSeek](https://platform.deepseek.com) key — required; every AI feature runs on it
- A [Tavily](https://tavily.com) key — recommended; grounds research, chat, visa and layover answers in a live web search (the free tier is 1,000 searches a month)
- A [Resend](https://resend.com) key for invite and reminder emails

### Setup

**1. Clone and install**

```bash
git clone https://github.com/Ripwords/ai-trip.git
cd ai-trip
bun install
```

**2. Configure environment**

```bash
cp .env.example .env
```

```bash
# Database — Neon, or the local Docker Postgres
DATABASE_URL=postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/db?sslmode=verify-full
DATABASE_URL_UNPOOLED=postgresql://user:pass@ep-xxx.region.aws.neon.tech/db?sslmode=verify-full

# Auth
BETTER_AUTH_SECRET=              # openssl rand -base64 32
NUXT_PUBLIC_BETTER_AUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret

# AI
DEEPSEEK_API_KEY=your-deepseek-api-key
TAVILY_API_KEY=your-tavily-api-key   # optional — features run without web search when unset

# Maps — public key is referer-restricted, private key is IP-restricted
NUXT_PUBLIC_GOOGLE_MAPS_API_KEY=your-browser-maps-key
NUXT_PRIVATE_GOOGLE_MAPS_API_KEY=your-server-maps-key

# Email
RESEND_API_KEY=re_xxxxx
RESEND_FROM_EMAIL=Plantrip <noreply@yourdomain.com>

# Notifications — optional; off while empty. bunx web-push generate-vapid-keys
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=

# Encryption for passports and confirmation numbers
ENCRYPTION_KEY=                  # openssl rand -base64 32

# Optional
AERODATABOX_API_KEY=             # RapidAPI free tier, ~600 calls/month
RECEIPT_STORAGE_DRIVER=database  # database | memory
```

**3. Set up the database**

```bash
bun run docker:dev    # optional — local Postgres via Docker Compose
bun run db:gen        # generate Drizzle schema + BetterAuth tables
bun run db:push       # push schema to the database
```

**4. Run it**

```bash
bun run dev           # http://localhost:3000
```

### Scripts

| Command                | Description                                 |
| ---------------------- | ------------------------------------------- |
| `bun run dev`          | Dev server with HMR                         |
| `bun run build`        | Production build                            |
| `bun run preview`      | Preview the production build                |
| `bun test`             | Run the test suite (86 test files)          |
| `bun run check`        | Format check + lint                         |
| `bun run fix`          | Autofix lint, then format                   |
| `bun run db:gen`       | Generate Drizzle schema + BetterAuth tables |
| `bun run db:push`      | Push schema changes                         |
| `bun run db:migrate`   | Run migrations                              |
| `bun run db:seed-test` | Seed test data                              |
| `bun run docker:dev`   | Start local Postgres                        |

> **Note:** `drizzle-kit` loads `.env` itself and overrides inline shell variables, so `DATABASE_URL=... bun run db:migrate` will **not** retarget the database the way you expect. Edit `.env` instead.

## Architecture

```
ai-trip/
├── app/                        # Nuxt client
│   ├── components/             # 48 Vue components
│   ├── composables/            # 31 composables (maps, exports, theme, motion…)
│   ├── layouts/                # App shells
│   ├── middleware/             # Auth route guard
│   ├── pages/                  # 10 route pages
│   ├── plugins/                # Nuxt plugins
│   └── lib/                    # Auth client
│
├── server/                     # Nitro backend
│   ├── api/                    # ~108 route handlers
│   ├── db/
│   │   ├── schema/             # 32 Drizzle tables
│   │   └── migrations/         # Drizzle migrations
│   ├── lib/
│   │   ├── ai.ts               # Intent classification + generation
│   │   ├── ai-config.ts        # Model registry & provider routing
│   │   ├── ai-tools.ts         # Tool definitions for the planner
│   │   ├── enrich.ts           # Google Places enrichment
│   │   ├── google-maps.ts      # Places / Distance Matrix wrapper
│   │   ├── segments.ts         # Travel-time computation
│   │   ├── encryption.ts       # AES-256-GCM
│   │   ├── receipt-storage.ts  # Pluggable receipt storage
│   │   └── auth.ts             # BetterAuth configuration
│   ├── utils/                  # Auth helpers, rate limiting, validation
│   └── tasks/                  # Scheduled cron tasks
│
├── shared/                     # Types shared across client and server
├── docs/                       # Design specs and implementation plans
├── docker/                     # Local Postgres compose file
└── public/                     # Static assets, PWA icons, 3D models
```

### Database domains

32 tables, grouped by concern:

| Domain            | Tables                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| **Auth**          | `user`, `session`, `account`, `verification`                                                   |
| **Trips**         | `trips`, `itinerary_days`, `activities`, `travel_segments`, `trip_ideas`, `stays`              |
| **Collaboration** | `trip_members`, `activity_log`, `activity_votes`, `activity_comments`, `activity_participants` |
| **AI**            | `ai_usage`, `trip_chat_messages`, `trip_generation_runs`                                       |
| **Planning**      | `checklists`, `checklist_items`, `reservations`, `packing_templates`                           |
| **Money**         | `expenses`, `expense_attachments`                                                              |
| **Profile**       | `user_profiles`, `user_passports`, `visited_countries`                                         |
| **Reference**     | `visa_requirements`, `flights`, `flight_api_cache`                                             |

## AI Pipeline

Plantrip is an **intent engine**, not a chatbot. A natural language request is classified into a structured operation, and each operation has a deterministic handler.

### Intent types

| Intent          | Example                          | What happens                                             |
| --------------- | -------------------------------- | -------------------------------------------------------- |
| `add`           | "Add a ramen shop near Shibuya"  | Grounded search → generate candidate → Places enrichment |
| `remove`        | "Remove the castle visit"        | Name-match → delete activity                             |
| `modify`        | "Change the restaurant to sushi" | Replace activity with a new resolved place               |
| `reschedule`    | "Move dinner earlier"            | Recompute schedule respecting opening hours              |
| `optimize`      | "Minimize walking time"          | Reorder using Distance Matrix travel times               |
| `fill_gaps`     | "Fill the empty afternoon"       | Generate activities for open time slots                  |
| `accommodation` | "Find a hotel near the station"  | Search and set the day's accommodation                   |
| `general`       | Mixed or unclear requests        | Best-effort interpretation                               |

### Model routing

Models are registered per handler in `server/lib/ai-config.ts`, so any handler can be re-pointed without touching business logic:

| Key       | Model             | Why                                    |
| --------- | ----------------- | -------------------------------------- |
| `default` | DeepSeek V4 Flash | Generation, layover tips, visa details |
| `discuss` | DeepSeek V4 Flash | Streaming chat with tool round-trips   |

DeepSeek is the only AI provider. Web search runs through [Tavily](https://tavily.com) (`server/lib/web-search.ts`) and feeds four features: the planner's research pass (cached 24h per destination and topic), the discuss chat's `webSearch` tool (at most 2 searches per message, cached 24h per query and shared across users), visa details (cached 7 days) and layover tips (cached 30 days). Each search costs one Tavily credit. Without `TAVILY_API_KEY`, or when a search fails, those features carry on from the model's own knowledge. Place facts are always checked against Google Places.

DeepSeek V4 defaults to a hidden _thinking_ phase that hurts latency and tool round-trips, so it is explicitly disabled; opting in runs at `reasoningEffort: "low"` to fit the 60s function ceiling.

### Schedule rules

The planner enforces schedules a human could actually walk:

- Activities constrained to 07:00–22:00
- Meal windows — breakfast 07:30–09:30, lunch 11:30–14:00, dinner 18:00–21:00
- 30-minute buffer between activities
- Venue opening hours respected
- Cross-day deduplication, so the same place is never suggested twice

### Rate limits

Each user gets **100 AI credits per month**, metered atomically. The trip page stays quiet about usage until 10 or fewer credits remain, then shows a short notice in the AI panel; the full count is under **Settings → AI credits**. Streaming turns are billed per step and settled non-idempotently at the end of the stream.

## API Reference

### Trips

| Method   | Endpoint                  | Description                                   |
| -------- | ------------------------- | --------------------------------------------- |
| `GET`    | `/api/trips`              | List the user's trips                         |
| `POST`   | `/api/trips`              | Create a trip (auto-generates itinerary days) |
| `GET`    | `/api/trips/:id`          | Trip details                                  |
| `PUT`    | `/api/trips/:id`          | Update a trip                                 |
| `DELETE` | `/api/trips/:id`          | Delete a trip                                 |
| `POST`   | `/api/trips/:id/share`    | Generate a share token                        |
| `POST`   | `/api/shared/:token/copy` | Copy a shared trip to your account            |

### Itinerary

| Method | Endpoint                                   | Description             |
| ------ | ------------------------------------------ | ----------------------- |
| `POST` | `/api/trips/:id/days/:dayId/ai`            | AI itinerary generation |
| `PUT`  | `/api/trips/:id/days/:dayId/reorder`       | Reorder activities      |
| `PUT`  | `/api/trips/:id/days/:dayId/accommodation` | Set accommodation       |
| `POST` | `/api/trips/:id/days/:dayId/restore`       | Undo day changes        |
| `GET`  | `/api/trips/:id/days/:dayId/segments`      | Travel segments         |

### Activities

| Method     | Endpoint                                         | Description                |
| ---------- | ------------------------------------------------ | -------------------------- |
| `POST`     | `/api/trips/:id/activities`                      | Add an activity            |
| `PUT`      | `/api/trips/:id/activities/:activityId`          | Update an activity         |
| `DELETE`   | `/api/trips/:id/activities/:activityId`          | Remove an activity         |
| `POST`     | `/api/trips/:id/activities/:activityId/move`     | Move to another day        |
| `GET`      | `/api/trips/:id/activities/removal-impact`       | What a removal would lose  |
| `POST`     | `/api/trips/:id/activities/:activityId/vote`     | Vote                       |
| `GET/POST` | `/api/trips/:id/ideas`                           | Saved for later            |
| `DELETE`   | `/api/trips/:id/ideas/:ideaId`                   | Remove a saved place       |
| `POST`     | `/api/trips/:id/ideas/:ideaId/promote`           | Add a saved place to a day |
| `GET/POST` | `/api/trips/:id/activities/:activityId/comments` | Comments                   |

### Members

| Method   | Endpoint                           | Description   |
| -------- | ---------------------------------- | ------------- |
| `GET`    | `/api/trips/:id/members`           | List members  |
| `POST`   | `/api/trips/:id/members`           | Invite member |
| `PUT`    | `/api/trips/:id/members/:memberId` | Update role   |
| `DELETE` | `/api/trips/:id/members/:memberId` | Remove member |

### Places

| Method | Endpoint                       | Description          |
| ------ | ------------------------------ | -------------------- |
| `GET`  | `/api/places/search`           | Search Google Places |
| `GET`  | `/api/places/:placeId/details` | Place details        |

### Travel documents

| Method     | Endpoint                      | Description             |
| ---------- | ----------------------------- | ----------------------- |
| `GET/POST` | `/api/user/passports`         | Manage passports        |
| `GET`      | `/api/visa/check`             | Check visa requirements |
| `GET/POST` | `/api/flights`                | Manage flights          |
| `POST`     | `/api/flights/import`         | Import a Flighty CSV    |
| `GET`      | `/api/flights/legs`           | Legs of a flight number |
| `GET/POST` | `/api/trips/:id/reservations` | Manage reservations     |

### Other

| Method     | Endpoint                 | Description             |
| ---------- | ------------------------ | ----------------------- |
| `GET`      | `/api/ai/usage`          | AI credits remaining    |
| `POST`     | `/api/ai/layover-tips`   | Layover recommendations |
| `GET/POST` | `/api/visited-countries` | Countries on Travels    |

## Security

- **Encryption at rest** — passport numbers and reservation confirmation numbers are AES-256-GCM encrypted
- **Sessions** — httpOnly cookies, 30-day expiry, JWE-cached session lookups
- **Rate limiting** — global 300 req/60s, with tighter per-route buckets; auth endpoints are bucketed separately so shared limits cannot cause spurious logouts
- **Content Security Policy** — nonce-based, via `nuxt-security`
- **Prompt sanitization** — user input is sanitized before reaching any model
- **Access control** — owner/editor/viewer roles checked on every trip-scoped request
- **Audit logging** — every mutation recorded with actor, action, and metadata

## Scheduled Tasks

| Schedule             | Task                      | Description                                                                        |
| -------------------- | ------------------------- | ---------------------------------------------------------------------------------- |
| Jan 1 & Jul 1, 03:00 | Visa data import          | Refresh cached visa requirements                                                   |
| Daily, 09:00 UTC     | Passport expiry check     | Email and notification reminders for expiring passports                            |
| Daily, 09:00 UTC     | Trip and flight reminders | Notifications a week before and the day before a trip, and the day before a flight |

## Contributing

Issues and pull requests are welcome. A few house rules:

- **Conventional Commits** — `feat:`, `fix:`, `chore:`, and friends
- **Tests first** — this project follows TDD; `bun test` should pass before you open a PR
- **Strict TypeScript** — no `any`, no `as unknown as X` unless genuinely unavoidable
- **Run `bun run check`** before pushing, and `bun run build` for anything touching Vue templates — typecheck alone does not catch template compile errors

Design specs and implementation plans for shipped features live in [`docs/`](docs/).

## License

[MIT](LICENSE) © Teoh Jia Jing
