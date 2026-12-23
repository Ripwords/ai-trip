import { writeFileSync } from "node:fs"
import { geoPath } from "d3-geo"
import { feature } from "topojson-client"
import type { GeometryCollection, Topology } from "topojson-specification"
import world from "../app/data/countries-50m.json"
import { routeMapProjection } from "../app/utils/route-map"

/** Grid cells per map unit. Finer than a screen pixel at the size the map is shown. */
const GRID = 4

function snapRing(ring: string): string {
  const points = ring
    .replace("Z", "")
    .split("L")
    .map((point) => point.split(",").map((value) => Math.round(Number(value) * GRID)))
  let [x = 0, y = 0] = points[0] ?? []
  let out = `M${x} ${y}l`
  let drawn = false
  for (const [nextX = 0, nextY = 0] of points.slice(1)) {
    if (nextX === x && nextY === y) continue
    const step = `${nextX - x} ${nextY - y}`
    out += drawn && !step.startsWith("-") ? ` ${step}` : step
    drawn = true
    x = nextX
    y = nextY
  }
  return `${out}${drawn ? "" : "0 0"}z`
}

/** The route map's land, drawn once here so the browser never has to project it. */
export function routeMapLand() {
  const topology = world as unknown as Topology
  const countries = feature(topology, topology.objects.countries as GeometryCollection)
  const draw = geoPath().projection(routeMapProjection)
  return {
    grid: GRID,
    countries: countries.features.flatMap((country) => {
      const path = draw(country)
      return path ? [path.split("M").slice(1).map(snapRing).join("")] : []
    }),
  }
}

if (import.meta.main) {
  const target = new URL("../app/data/route-map-land.json", import.meta.url)
  writeFileSync(target, `${JSON.stringify(routeMapLand(), null, 2)}\n`)
}
