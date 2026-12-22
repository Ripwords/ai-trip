import type { LocationQuery, LocationQueryRaw } from "vue-router"

const MOVED: Readonly<Record<string, { path: string; query: LocationQueryRaw }>> = {
  "/explore": { path: "/travels", query: {} },
  "/passport": { path: "/travels", query: { view: "history" } },
}

/** Where an old address lives now, or null when it has not moved. */
export function movedPage(path: string, query: LocationQuery) {
  const moved = MOVED[path.replace(/\/+$/, "")]
  return moved ? { path: moved.path, query: { ...query, ...moved.query } } : null
}
