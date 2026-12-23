# Development guide

Setup, architecture and API reference. For what the app does, see the [manual](manual.md).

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

# Encryption for passports and confirmation numbers
ENCRYPTION_KEY=                  # openssl rand -base64 32

# Optional
AERODATABOX_API_KEY=             # RapidAPI free tier, ~600 calls/month
RECEIPT_STORAGE_DRIVER=database  # database | memory

# Notifications — optional; off while empty. bunx web-push generate-vapid-keys
# Keep the same pair for good: changing it disconnects every device
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
```

**3. Set up the database**

```bash
bun run docker:dev    # optional — local Postgres via Docker Compose
                      # then set DATABASE_URL and DATABASE_URL_UNPOOLED to
                      # postgresql://postgres:postgres@localhost:5437/ai_trip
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
| `bun run map:land`     | Redraw the dashboard route map's land       |

> **Note:** `drizzle-kit` loads `.env` itself and overrides inline shell variables, so `DATABASE_URL=... bun run db:migrate` will **not** retarget the database the way you expect. Edit `.env` instead.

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

## Public Pages and Crawlers

Four pages are indexable: `/`, `/how-it-works`, `/group-trip-planner` and `/before-you-fly`. Their titles, descriptions, FAQ answers and product limits live in `shared/utils/public-site.ts`. The pages, their structured data, `/sitemap.xml` and `/llms.txt` are all built from it, so change a fact there once.

- **Adding a page** — add it to `GUIDE_PAGES`, create the page with `<PublicGuide>`, and give its route `isr: 600`. The cached HTML is shared, so never render anything about the visitor on it
- **Adding a private route** — add its prefix to `shared/utils/crawler-policy.ts`. `DISALLOWED_PREFIXES` go into robots.txt and get `noindex`. `NOINDEX_ONLY_PREFIXES` get `noindex` but stay crawlable, so link previews of shared trips and recaps work and search engines can see the `noindex`
- **AI crawlers** — search and assistant bots (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot and others) follow the same rules as Googlebot. Crawlers in `BLOCKED_AI_CRAWLERS`, mostly model training, get `Disallow: /`
- **Do not set `blockAiBots`** — `@nuxtjs/robots` matches the visitor's user agent against its own groups and answers a blocked bot with `noindex`. On an ISR page that response could be cached for everyone. `server/plugins/block-training-crawlers.ts` adds the group as text to avoid this
- **Share image** — `public/og.png`, 1200x630. Its alt text is in `app/composables/usePublicPageSeo.ts`; change both together
- **Dated facts** — the passport rules on `/before-you-fly` say when they were read. Check the linked official sources before moving that date

## Security

- **Encryption at rest** — passport numbers and reservation confirmation numbers are AES-256-GCM encrypted
- **Sessions** — httpOnly cookies, 30-day expiry, JWE-cached session lookups
- **Rate limiting** — global 300 req/60s, with tighter per-route buckets; auth endpoints are bucketed separately so shared limits cannot cause spurious logouts
- **Content Security Policy** — nonce-based, via `nuxt-security`
- **Prompt sanitization** — user input is sanitized before reaching any model
- **Access control** — owner/editor/viewer roles checked on every trip-scoped request
- **Audit logging** — every mutation recorded with actor, action, and metadata

## Scheduled Tasks

| Schedule                 | Task                      | Description                                                                        |
| ------------------------ | ------------------------- | ---------------------------------------------------------------------------------- |
| Jan 1 & Jul 1, 03:00 UTC | Visa data import          | Refresh cached visa requirements                                                   |
| Daily, 09:00 UTC         | Passport expiry check     | Email and notification reminders for expiring passports                            |
| Daily, 09:00 UTC         | Trip and flight reminders | Notifications a week before and the day before a trip, and the day before a flight |

## Contributing

Issues and pull requests are welcome. A few house rules:

- **Conventional Commits** — `feat:`, `fix:`, `chore:`, and friends
- **Tests first** — this project follows TDD; `bun test` should pass before you open a PR
- **Strict TypeScript** — no `any`, no `as unknown as X` unless genuinely unavoidable
- **Run `bun run check`** before pushing, and `bun run build` for anything touching Vue templates — typecheck alone does not catch template compile errors

Design specs and implementation plans for shipped features live in [`docs/superpowers/`](superpowers/).
