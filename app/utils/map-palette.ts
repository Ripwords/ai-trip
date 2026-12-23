/** Base colours for the flat maps. Their dark water blends into the page. */
export const MAP_PALETTE = {
  light: {
    water: "#c7dfed",
    land: "#f9f6f2",
    landHover: "#ffffff",
    border: "#c1bdb5",
    visited: "#df784e",
    layover: "#c7ae72",
    want: "#7fb9e1",
    route: "#933603",
  },
  dark: {
    water: "#181410",
    land: "#393632",
    landHover: "#45423d",
    border: "#4e4b46",
    visited: "#e89270",
    layover: "#9c895a",
    want: "#6491b1",
    route: "#f4a98b",
  },
} as const

export type MapPalette = Readonly<Record<keyof typeof MAP_PALETTE.light, string>>

export function mapPalette(isDark: boolean): MapPalette {
  return isDark ? MAP_PALETTE.dark : MAP_PALETTE.light
}

// Keep the globe visible all the way around, including where land meets the rim.
// Lighter status fills retain contrast against the lighter land.
const GLOBE_PALETTE = {
  light: { ...MAP_PALETTE.light, background: "#f8f4ec", rim: "#887866" },
  dark: {
    ...MAP_PALETTE.dark,
    background: "#151410",
    rim: "#bba68d",
    water: "#3e3831",
    land: "#645e55",
    border: "#28241f",
    visited: "#ffa885",
    layover: "#eec878",
    want: "#8fc8f0",
  },
}

export function globePalette(isDark: boolean) {
  return isDark ? GLOBE_PALETTE.dark : GLOBE_PALETTE.light
}
