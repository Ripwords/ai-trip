export interface NavTab {
  label: string
  icon: string
  to: string
}

export const NAV_TABS: readonly NavTab[] = [
  { label: "Trips", icon: "lucide:map", to: "/dashboard" },
  { label: "Flights", icon: "lucide:plane", to: "/flights" },
  { label: "Travels", icon: "lucide:globe", to: "/passport" },
]

/** Pages that belong to a tab without living under its address. */
const ALSO_UNDER: Readonly<Record<string, string>> = {
  "/dashboard": "/trips",
  "/passport": "/recap",
}

const isUnder = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

export function isTabActive(to: string, path: string): boolean {
  const also = ALSO_UNDER[to]
  return isUnder(path, to) || (also !== undefined && isUnder(path, also))
}
