/** Self-contained: with no connection there is nothing else to load. */
export function offlinePage(hasSavedTrips: boolean): Response {
  const saved = hasSavedTrips
    ? `<p>Trips you opened before are still on this device.</p><a class="main" href="/dashboard">Open saved trips</a><a href="">Try again</a>`
    : `<p>Check your connection, then try again.</p><a class="main" href="">Try again</a>`
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>You're offline · Plantrip</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
:root{color-scheme:light dark;--bg:#f8f4ec;--ink:#2b211a;--soft:#6b5c50;--line:#d9cdbb}
@media(prefers-color-scheme:dark){:root{--bg:#1a1512;--ink:#f3ebe0;--soft:#b9a999;--line:#4a3e35}}
body{margin:0;min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:12px;padding:24px;box-sizing:border-box;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;text-align:center}
h1{margin:0;font-size:24px}p{margin:0;color:var(--soft);max-width:32ch}
a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;color:inherit;text-decoration:none}
.main{margin-top:8px;border:1px solid var(--line);border-radius:12px;font-weight:600}
</style></head><body><h1>You're offline</h1>${saved}</body></html>`
  return new Response(html, {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  })
}
