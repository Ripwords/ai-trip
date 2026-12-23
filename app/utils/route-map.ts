import { geoNaturalEarth1 } from "d3-geo"

export const ROUTE_MAP_WIDTH = 1000
export const ROUTE_MAP_HEIGHT = 500

export const routeMapProjection = geoNaturalEarth1()
  .scale(180)
  .translate([ROUTE_MAP_WIDTH / 2, ROUTE_MAP_HEIGHT / 2 + 10])
