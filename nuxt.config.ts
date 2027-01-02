import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
// Single source of truth for the function timeout. The AI endpoints' wall-clock
// guards (TURN_TIME_BUDGET_MS, GENERATION_MODEL_BUDGET_MS) are sized against
// this number, and a test asserts they keep headroom under it. Safe to import
// here: ai-credit-cost.ts has zero imports of its own by design.
import { VERCEL_FUNCTION_MAX_DURATION_SECONDS } from "./server/utils/ai-credit-cost"
import { DISALLOWED_PREFIXES, noindexRouteRules } from "./shared/utils/crawler-policy"
import { GUIDES, HOME_PAGE, PRODUCT_DEFINITION, PUBLIC_PAGES } from "./shared/utils/public-site"

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  site: {
    url: process.env.NUXT_PUBLIC_BETTER_AUTH_URL || "",
    name: "Plantrip",
    description: HOME_PAGE.description,
    defaultLocale: "en",
  },

  app: {
    head: {
      htmlAttrs: { lang: "en" },
      meta: [
        {
          name: "viewport",
          // No `maximum-scale` / `user-scalable=no`: pinch-zoom must stay
          // available (WCAG 1.4.4). It was previously there to stop iOS
          // auto-zooming when a sub-16px input takes focus; the fix for that is
          // 16px form controls, not disabling zoom for everyone. useKeyboardOpen
          // already ignores visualViewport changes while scale > 1.05, so a
          // pinch is not mistaken for the keyboard opening.
          content:
            "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
        },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-title", content: "Plantrip" },
      ],
      link: [
        { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon-180x180.png" },
      ],
      script: [],
    },
  },
  compatibilityDate: "2025-07-15",
  future: {
    compatibilityVersion: 5,
  },
  experimental: {
    nitroAutoImports: true,
    // On, a chunk keeps its name when only the entry changed, but Vite still lists
    // the new entry inside it. Browsers cache chunks for good, so the old copy then
    // fails the new page's integrity check and the page doesn't open.
    entryImportMap: false,
  },
  nitro: {
    // Pin the serverless function timeout instead of inheriting the plan
    // default. The discuss endpoint strips its toolset at TURN_TIME_BUDGET_MS
    // (40s) and day generation caps its model phase at
    // GENERATION_MODEL_BUDGET_MS (35s); both assume they have room to finish
    // and settle credits inside this ceiling. Left unset, the platform default
    // applied — and if that were under the budgets the guards could never fire: the
    // process would be killed mid-flight, skipping the refund entirely and
    // billing the traveler for work they never received.
    //
    // Nitro bundles all server routes into one function, so this is global.
    // 60s is the Vercel HOBBY ceiling and this project is on Hobby — a higher
    // value is rejected at build time. On Pro this can go to 300s; raise it in
    // ai-credit-cost.ts (the constant imported above) together with
    // TURN_TIME_BUDGET_MS and GENERATION_MODEL_BUDGET_MS, which are sized
    // against it and guarded by a headroom test.
    vercel: {
      functions: {
        maxDuration: VERCEL_FUNCTION_MAX_DURATION_SECONDS,
      },
    },
    experimental: {
      tasks: true,
    },
    scheduledTasks: {
      // Import visa requirements dataset every 6 months (Jan 1 and Jul 1 at 3am)
      "0 3 1 1,7 *": "import-visa-data",
      // Passport, trip and flight reminders, daily at 9am UTC
      "0 9 * * *": ["check-passport-expiry", "send-reminders"],
    },
    // Persist `defineCachedFunction` results across serverless invocations.
    // Without this, Nitro defaults to in-memory storage and every Vercel
    // cold start re-pays Google Places. Activates only when the Upstash
    // env vars are present (Vercel Marketplace > Upstash KV provisions them).
    ...(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN
      ? {
          storage: {
            cache: {
              driver: "upstash",
              url: process.env.KV_REST_API_URL,
              token: process.env.KV_REST_API_TOKEN,
            },
          },
        }
      : {}),
    // Keep `import "zod/compile"` in the bundle. Nitro replaces Rollup's
    // treeshake.moduleSideEffects with its own matcher, which consults this
    // allowlist and never reads a package's own `sideEffects` field. Zod
    // declares `sideEffects: ["./compile.js"]`, but Nitro cannot see it, so
    // every side-effect-only `import "zod/compile"` was dropped from
    // .output and the AOT compiler never installed in production. It still
    // ran under `nuxt dev` and `bun test`, neither of which treeshakes,
    // which is what made the no-op invisible.
    moduleSideEffects: ["zod/compile"],
    externals: {
      // A cold server reads every file these packages are split into before it
      // can answer. Bundled, it reads 304 files instead of 1,295.
      // Before adding one, check it declares `"sideEffects": false`: Nitro drops
      // imports made only for their side effects (see moduleSideEffects above).
      inline: [
        "better-auth",
        "@better-auth",
        "better-call",
        "@better-fetch",
        "kysely",
        "zod",
        "drizzle-orm",
        "libphonenumber-js",
        "jose",
        "@noble",
      ],
      external: ["@neondatabase/serverless", "pg", "better-sqlite3", "@resvg/resvg-js", "sharp"],
      traceOptions: {
        ignore: [
          "**/node_modules/drizzle-kit/**",
          "**/node_modules/typescript/**",
          "**/node_modules/oxlint/**",
          "**/node_modules/oxfmt/**",
          "**/node_modules/@oxlint/**",
          "**/node_modules/@oxfmt/**",
          "**/node_modules/@rolldown/**",
          "**/node_modules/@stencil/**",
          "**/node_modules/prettier/**",
          "**/node_modules/@esbuild/**",
          "**/node_modules/fb-dotslash/**",
          "**/node_modules/jiti/**",
          "**/node_modules/rollup/**",
          "**/node_modules/vite/**",
          "**/node_modules/terser/**",
          "**/node_modules/nitropack/**",
          "**/node_modules/@vite-pwa/**",
        ],
      },
    },
  },
  css: ["~/assets/css/tailwind.css"],
  devtools: { enabled: process.env.NODE_ENV !== "production" },
  modules: [
    "@tresjs/nuxt",
    "@nuxt/icon",
    "@nuxt/image",
    "nuxt-security",
    "dayjs-nuxt",
    "@vite-pwa/nuxt",
    "@nuxtjs/seo",
    "@vercel/analytics",
  ],
  // In the build, so icons are there offline and never pop in after the page.
  icon: {
    clientBundle: { scan: { globInclude: ["app/**/*.{vue,ts}", "shared/**/*.ts"] } },
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: [
        "three",
        "better-auth/vue",
        "@vue/devtools-core",
        "@vue/devtools-kit",
        "@googlemaps/js-api-loader",
        "dayjs", // CJS
        "dayjs/plugin/updateLocale", // CJS
        "dayjs/plugin/relativeTime", // CJS
        "dayjs/plugin/utc", // CJS
        "@better-auth/infra/client",
        "vue-draggable-plus",
        "sortablejs",
        "better-auth/client/plugins",
        "@googlemaps/markerclusterer",
        "@unhead/schema-org/vue",
        "d3-geo",
        "topojson-client",
        "@tresjs/cientos",
        "three/examples/jsm/loaders/FBXLoader.js",
        "vue-border-beam",
        "marked",
        "dompurify",
      ],
    },
  },
  runtimeConfig: {
    public: {
      betterAuthUrl: "",
      googleMapsApiKey: "",
    },
    privateGoogleMapsApiKey: "",
  },

  // PWA Configuration
  pwa: {
    // Our own worker, built from service-worker/sw.ts. It precaches nothing:
    // pages always come from the network when there is one, so a deploy can never
    // strand anyone on old files.
    strategies: "injectManifest",
    srcDir: fileURLToPath(new URL("./service-worker", import.meta.url)),
    filename: "sw.ts",
    injectManifest: { injectionPoint: undefined },
    pwaAssets: {
      config: true,
      includeHtmlHeadLinks: true,
      overrideManifestIcons: true,
      injectThemeColor: false, // app/plugins/dark-mode.ts follows the theme
    },
    manifest: {
      name: "Plantrip: AI trip planner",
      short_name: "Plantrip",
      description: HOME_PAGE.description,
      theme_color: "#f8f4ec",
      background_color: "#f8f4ec",
      display: "standalone",
      orientation: "portrait",
      id: "/dashboard",
      start_url: "/dashboard",
      scope: "/",
      shortcuts: [
        { name: "Plan a trip", url: "/trips/new" },
        { name: "Flights", url: "/flights" },
      ],
      icons: [
        {
          src: "pwa-64x64.png",
          sizes: "64x64",
          type: "image/png",
        },
        {
          src: "pwa-192x192.png",
          sizes: "192x192",
          type: "image/png",
        },
        {
          src: "pwa-512x512.png",
          sizes: "512x512",
          type: "image/png",
        },
        {
          src: "maskable-icon-512x512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    },
    // app/plugins/service-worker.client.ts registers it. The module's own plugin
    // reloads an open page when a new worker takes over.
    client: { registerPlugin: false },
    devOptions: {
      enabled: false, // enable for PWA testing in dev
    },
  },

  security: {
    nonce: true,
    headers: {
      strictTransportSecurity: {
        maxAge: 31536000,
        includeSubdomains: true,
        preload: true,
      },
      crossOriginEmbedderPolicy: "unsafe-none",
      contentSecurityPolicy: {
        "default-src": ["'self'"],
        "script-src": [
          "'self'",
          "'strict-dynamic'",
          "'nonce-{{nonce}}'",
          "https://maps.googleapis.com",
        ],
        "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
        "img-src": [
          "'self'",
          "data:",
          "https:",
          "https://*.googleapis.com",
          "https://*.gstatic.com",
          "https://*.googleusercontent.com",
        ],
        "connect-src": [
          "'self'",
          "https://maps.googleapis.com",
          "https://places.googleapis.com",
          "https://fonts.googleapis.com",
          "https://accounts.google.com",
          "https://*.public.blob.vercel-storage.com",
        ],
        "worker-src": ["'self'"],
        "frame-src": ["https://maps.googleapis.com", "https://accounts.google.com"],
      },
    },
    rateLimiter: {
      tokensPerInterval: 300,
      interval: 60000,
      headers: true,
    },
  },

  // The AI training crawlers are added by server/plugins/block-training-crawlers.ts,
  // which explains why they are not a group here.
  robots: {
    disallow: ["/api", ...DISALLOWED_PREFIXES],
  },

  // Listed by hand rather than discovered from app/pages, so a new private page
  // can never slip in.
  sitemap: {
    excludeAppSources: true,
    urls: PUBLIC_PAGES.map((page) => page.path),
    cacheMaxAgeSeconds: 600,
  },

  // Schema.org structured data
  schemaOrg: {
    identity: {
      type: "Organization",
      name: "Plantrip",
      logo: "/image.png",
      description: PRODUCT_DEFINITION,
    },
  },

  // OG Image defaults
  ogImage: {
    defaults: {
      width: 1200,
      height: 630,
    },
  },

  routeRules: {
    // Landing page is static marketing content. `isr: 600` caches it at the
    // edge for 10 minutes; do NOT use `isr: true` — on Vercel that cache
    // survives deploys indefinitely, so a single bad render (e.g. an upstream
    // error page captured into the payload) would be served to every visitor
    // forever. Authenticated visitors get redirected to /dashboard by the
    // client-side auth middleware after hydration.
    "/": { isr: 600 },
    // The other public pages are the same for everyone, so the same rules apply.
    ...Object.fromEntries(GUIDES.map((page) => [page.path, { isr: 600 }])),
    ...noindexRouteRules(),
    "/api/places/search": {
      security: {
        rateLimiter: { tokensPerInterval: 60, interval: 60000 },
      },
    },
    // Session reads are a HOT path: the global auth middleware calls
    // get-session on nearly every protected navigation, so ~1 request per route
    // change. The rate limiter keys on `ip + matched route pattern`, meaning a
    // single shared bucket for everything under /api/auth/**. At 30/min that
    // tripped after ~25 navigations and returned 429 for a perfectly valid
    // session — which the middleware then read as "signed out". Give the read
    // path room; keep the strict budget on the credential endpoints below,
    // which is what actually needs brute-force protection.
    "/api/auth/get-session": {
      security: {
        rateLimiter: { tokensPerInterval: 300, interval: 60000 },
        xssValidator: false,
      },
    },
    // Same bucket-sharing trap as get-session above, one level down: everything
    // under /api/auth/oauth2/** keys on a single ip + pattern bucket, so
    // authorize, consent, public-client, userinfo AND token refresh all draw
    // from one budget. 30/min is a credential-endpoint budget and would strand
    // an office or VPN egress IP whose users connect the same MCP client, or a
    // long-lived agent refreshing its access token. 120 leaves room for that
    // while staying well under the global 300 — these are deliberate,
    // low-frequency actions per user, not a per-navigation read like
    // get-session. Note better-auth applies its own 30/60s limit to
    // /oauth2/authorize independently of this.
    "/api/auth/oauth2/**": {
      security: {
        rateLimiter: { tokensPerInterval: 120, interval: 60000 },
        xssValidator: false,
      },
    },
    "/api/auth/**": {
      security: {
        rateLimiter: { tokensPerInterval: 30, interval: 60000 },
        xssValidator: false,
      },
    },
    // Tool calling, not a credential endpoint: one agent session opens with
    // initialize + tools/list and then spends a request per tool call, so a
    // single multi-step planning turn can run to dozens. 30/min would break
    // ordinary use. This sits in the same class as get-session — a hot path
    // driven by normal usage — so it gets the same 300. Bearer-token auth
    // scopes it, the monthly AI credit caps the expensive work behind it, and
    // the underlying trip endpoints keep their own limits; this is a burst
    // guard, not the security control. xssValidator off because JSON-RPC
    // arguments legitimately carry free text (place names, trip notes).
    "/api/mcp": {
      security: {
        rateLimiter: { tokensPerInterval: 300, interval: 60000 },
        xssValidator: false,
      },
    },
    // Unauthenticated, cacheable OAuth/OIDC discovery documents that every MCP
    // client fetches before it can do anything at all. Rate-limiting these into
    // a 429 breaks connection setup with an error that points nowhere near the
    // cause, and several clients behind one NAT all probe them independently.
    "/.well-known/**": {
      security: {
        rateLimiter: { tokensPerInterval: 600, interval: 60000 },
      },
    },
    // Calendar subscriptions are fetched by Google/Apple/Microsoft servers, not
    // by browsers, and the limiter keys on ip + rule. Every Plantrip user who
    // subscribes in Google Calendar shares Google's few fetcher IPs, so a tight
    // limit here 429s everyone's feed at once. The 256-bit token makes a
    // generous limit safe against guessing.
    "/api/calendar/**": {
      security: {
        rateLimiter: { tokensPerInterval: 600, interval: 60000 },
        xssValidator: false,
      },
    },
    // Recap images are rendered per request (satori + resvg), and link-preview
    // crawlers fetch og.png from shared IPs; 60/min per IP covers both.
    "/api/recap/**": {
      security: {
        rateLimiter: { tokensPerInterval: 60, interval: 60000 },
      },
    },
    // Each copy writes a whole trip (days, activities, segments); nobody copies
    // ten trips a minute by hand.
    // Wrong codes are counted in the database; this only keeps a flood off it.
    "/api/shared/*/join": {
      security: {
        rateLimiter: { tokensPerInterval: 30, interval: 60000 },
      },
    },
    "/api/shared/*/copy": {
      security: {
        rateLimiter: { tokensPerInterval: 10, interval: 60000 },
      },
    },
    "/api/visa/**": {
      security: {
        rateLimiter: { tokensPerInterval: 120, interval: 60000 },
      },
    },
    "/api/ai/layover-tips": {
      security: {
        rateLimiter: { tokensPerInterval: 10, interval: 60000 },
      },
    },
    // Per-route burst limit on the expensive model-backed endpoints. The
    // monthly application-level credit (tryConsumeAiCredit) caps total usage,
    // but it can't stop a malicious user from firing 100 parallel requests
    // inside one second and bypassing the global 300/min — this does.
    "/api/trips/*/discuss": {
      security: {
        rateLimiter: { tokensPerInterval: 5, interval: 60000 },
      },
    },
    // Generate drafts a whole trip through here one day after another, so this
    // has to stay above that pace. Monthly AI credits cap the spend.
    "/api/trips/*/days/*/ai": {
      security: {
        rateLimiter: { tokensPerInterval: 15, interval: 60000 },
      },
    },
    // The deep (AI judgment) review runs a DeepSeek agent loop with Places and
    // Distance Matrix tools attached, so it belongs with the other model-calling
    // endpoints rather than under the global 300/min. The plain deterministic
    // review shares this route and the panel re-fires it on every day switch,
    // which is why the budget is 20 rather than the 5 `discuss` gets. The AI
    // branch is additionally capped by the monthly credit.
    "/api/trips/*/review": {
      security: {
        rateLimiter: { tokensPerInterval: 20, interval: 60000 },
      },
    },
    // Receipt uploads (#48) are the only endpoint that accepts megabytes at a
    // time. The per-expense count and the 5 MB size limit bound one request;
    // this bounds how fast they can arrive.
    "/api/trips/*/expenses/*/attachments": {
      security: {
        rateLimiter: { tokensPerInterval: 20, interval: 60000 },
      },
    },
    // Starting a run can spend an outline credit and calls the model, so it gets
    // the same burst limit as the other model-backed endpoints. The free GET
    // shares it: a tab polls this at most once per generate press.
    "/api/trips/*/generation-run": {
      security: {
        rateLimiter: { tokensPerInterval: 10, interval: 60000 },
      },
    },
    "/api/trips/*/members/invite": {
      security: {
        rateLimiter: { tokensPerInterval: 10, interval: 60000 },
      },
    },
    "/api/trips": {
      security: {
        rateLimiter: { tokensPerInterval: 20, interval: 60000 },
      },
    },
    "/api/flights": {
      security: {
        rateLimiter: { tokensPerInterval: 30, interval: 60000 },
      },
    },
    "/api/visited-countries/**": {
      security: {
        rateLimiter: { tokensPerInterval: 60, interval: 60000 },
      },
    },
  },
})
