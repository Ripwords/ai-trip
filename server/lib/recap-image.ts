import { Resvg } from "@resvg/resvg-js"
import * as flagSvgs from "country-flag-icons/string/3x2"
import satori from "satori"
import type { YearRecap } from "#shared/utils/recap"

/**
 * Draws a recap as a boarding pass: the 1200×630 link preview ("og") and the
 * 1080×1920 story image. Plain satori element objects, no JSX, so this stays
 * an ordinary server module.
 */

export type RecapImageFormat = "og" | "story"

export interface RecapFonts {
  regular: ArrayBuffer | Buffer
  bold: ArrayBuffer | Buffer
}

const SIZES: Record<RecapImageFormat, { width: number; height: number }> = {
  og: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
}

// Boarding Pass theme, light: warm paper, espresso ink, tangerine accent.
const PAPER = "#f8f4ec"
const CARD = "#fffdf8"
const INK = "#1c1810"
const MUTED = "#5b5851"
const RULE = "#e6e0d6"
const ACCENT = "#c34800"

const MAX_NAME = 40

type Style = Record<string, string | number>
interface Node {
  type: string
  props: { style?: Style; src?: string; width?: number; height?: number; children?: Child }
}
type Child = Node | string | Array<Node | string>

function div(style: Style, children?: Child): Node {
  return { type: "div", props: { style: { display: "flex", ...style }, children } }
}

function flagImage(code: string, height: number): Node | null {
  const svg = (flagSvgs as Record<string, string | undefined>)[code]
  if (!svg) return null
  const width = Math.round(height * 1.5)
  return {
    type: "img",
    props: {
      src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      width,
      height,
      style: { borderRadius: Math.round(height / 8), border: `1px solid ${RULE}` },
    },
  }
}

const formatNumber = (n: number) => n.toLocaleString("en-US")

function stats(recap: YearRecap): { label: string; value: string }[] {
  const items = [
    {
      label: recap.countries.length === 1 ? "Country" : "Countries",
      value: formatNumber(recap.countries.length),
    },
    { label: recap.trips === 1 ? "Trip" : "Trips", value: formatNumber(recap.trips) },
    { label: recap.flights === 1 ? "Flight" : "Flights", value: formatNumber(recap.flights) },
    { label: "Km flown", value: formatNumber(recap.distanceKm) },
    { label: recap.daysAway === 1 ? "Day away" : "Days away", value: formatNumber(recap.daysAway) },
  ]
  return items.filter((s) => s.value !== "0")
}

export function recapHeadline(recap: YearRecap, displayName: string | null): string {
  const name = displayName?.trim().slice(0, MAX_NAME)
  const subject = name ? `${name}'s ${recap.year}` : `My ${recap.year}`
  return `${subject} in travel${recap.partial ? " so far" : ""}`
}

function extras(recap: YearRecap): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = []
  if (recap.earthLaps != null)
    lines.push({ label: "Around the Earth", value: `${recap.earthLaps}×` })
  if (recap.longestFlightKm != null) {
    lines.push({ label: "Longest flight", value: `${formatNumber(recap.longestFlightKm)} km` })
  }
  return lines
}

function extraLine(
  line: { label: string; value: string },
  labelSize: number,
  valueSize: number,
): Node {
  return div({ flexDirection: "column" }, [
    div({ fontSize: labelSize, color: MUTED }, line.label.toUpperCase()),
    div({ fontSize: valueSize, fontWeight: 700, color: INK }, line.value),
  ])
}

function flagRow(recap: YearRecap, height: number, max: number, gap: number): Node {
  const shown = recap.countries.slice(0, max)
  const rest = recap.countries.length - shown.length
  const flags = shown.map((c) => flagImage(c.code, height)).filter((n): n is Node => n != null)
  const more =
    rest > 0
      ? [div({ fontSize: height * 0.6, color: MUTED, alignItems: "center", height }, `+${rest}`)]
      : []
  return div({ flexWrap: "wrap", gap, alignItems: "center" }, [...flags, ...more])
}

function perforation(vertical: boolean, length: number): Node {
  const notch = 36
  const holes = div(
    vertical
      ? {
          position: "absolute",
          left: -notch / 2,
          top: -notch / 2,
          width: notch,
          height: length + notch,
          justifyContent: "space-between",
          flexDirection: "column",
        }
      : {
          position: "absolute",
          top: -notch / 2,
          left: -notch / 2,
          height: notch,
          width: length + notch,
          justifyContent: "space-between",
        },
    [
      div({ width: notch, height: notch, borderRadius: notch, backgroundColor: PAPER }),
      div({ width: notch, height: notch, borderRadius: notch, backgroundColor: PAPER }),
    ],
  )
  return holes
}

function ogTree(recap: YearRecap, displayName: string | null): Node {
  const items = stats(recap)
  return div(
    { width: "100%", height: "100%", backgroundColor: PAPER, padding: 40, fontFamily: "DM Sans" },
    div(
      {
        flex: 1,
        backgroundColor: CARD,
        borderRadius: 28,
        border: `2px solid ${RULE}`,
        overflow: "hidden",
      },
      [
        div(
          {
            flex: 1,
            flexDirection: "column",
            padding: "44px 48px",
            justifyContent: "space-between",
          },
          [
            div({ flexDirection: "column", gap: 10 }, [
              div(
                { fontSize: 22, fontWeight: 700, letterSpacing: 4, color: ACCENT },
                "PLANTRIP · BOARDING PASS",
              ),
              div(
                { fontSize: 50, fontWeight: 700, color: INK, lineHeight: 1.1 },
                recapHeadline(recap, displayName),
              ),
            ]),
            div(
              { gap: 40 },
              items
                .slice(0, 4)
                .map((s) =>
                  div({ flexDirection: "column" }, [
                    div({ fontSize: 64, fontWeight: 700, color: INK, lineHeight: 1 }, s.value),
                    div({ fontSize: 22, color: MUTED, marginTop: 6 }, s.label.toUpperCase()),
                  ]),
                ),
            ),
            flagRow(recap, 36, 14, 12),
          ],
        ),
        div(
          {
            position: "relative",
            width: 300,
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "44px 36px",
            borderLeft: `3px dashed ${RULE}`,
            backgroundColor: CARD,
          },
          [
            perforation(true, 550),
            div({ flexDirection: "column" }, [
              div({ fontSize: 20, color: MUTED, letterSpacing: 3 }, "YEAR"),
              div(
                { fontSize: 88, fontWeight: 700, color: ACCENT, lineHeight: 1 },
                String(recap.year),
              ),
            ]),
            div(
              { flexDirection: "column", gap: 18 },
              extras(recap).map((line) => extraLine(line, 18, 34)),
            ),
            div({ fontSize: 24, fontWeight: 700, color: INK }, "plantrip.my"),
          ],
        ),
      ],
    ),
  )
}

function storyTree(recap: YearRecap, displayName: string | null): Node {
  const items = stats(recap)
  return div(
    {
      width: "100%",
      height: "100%",
      backgroundColor: PAPER,
      padding: "120px 72px",
      fontFamily: "DM Sans",
      flexDirection: "column",
    },
    div(
      {
        flex: 1,
        flexDirection: "column",
        backgroundColor: CARD,
        borderRadius: 40,
        border: `3px solid ${RULE}`,
        overflow: "hidden",
      },
      [
        div({ flexDirection: "column", padding: "64px 64px 48px", gap: 20 }, [
          div(
            { fontSize: 30, fontWeight: 700, letterSpacing: 6, color: ACCENT },
            "PLANTRIP · BOARDING PASS",
          ),
          div(
            { flexDirection: "column", fontSize: 68, fontWeight: 700, color: INK, lineHeight: 1.1 },
            // "Jia's 2026" / "in travel so far": break where a reader pauses, not mid-phrase.
            recapHeadline(recap, displayName)
              .split(/ (?=in travel)/)
              .map((part) => div({}, part)),
          ),
        ]),
        div(
          { flexWrap: "wrap", padding: "0 64px", rowGap: 48 },
          items.map((s) =>
            div({ flexDirection: "column", width: "50%" }, [
              div({ fontSize: 110, fontWeight: 700, color: INK, lineHeight: 1 }, s.value),
              div({ fontSize: 32, color: MUTED, marginTop: 8 }, s.label.toUpperCase()),
            ]),
          ),
        ),
        div({ padding: "56px 64px 0" }, flagRow(recap, 56, 24, 16)),
        div({ flex: 1 }),
        div(
          {
            position: "relative",
            flexDirection: "column",
            gap: 14,
            padding: "48px 64px 56px",
            borderTop: `4px dashed ${RULE}`,
          },
          [
            perforation(false, 930),
            div(
              { gap: 64 },
              extras(recap).map((line) => extraLine(line, 28, 52)),
            ),
            div({ justifyContent: "space-between", alignItems: "flex-end", marginTop: 16 }, [
              div(
                { fontSize: 120, fontWeight: 700, color: ACCENT, lineHeight: 1 },
                String(recap.year),
              ),
              div({ fontSize: 40, fontWeight: 700, color: INK }, "plantrip.my"),
            ]),
          ],
        ),
      ],
    ),
  )
}

export async function renderRecapImage(
  recap: YearRecap,
  opts: { format: RecapImageFormat; displayName: string | null; fonts: RecapFonts },
): Promise<Buffer> {
  const { width, height } = SIZES[opts.format]
  const tree =
    opts.format === "og" ? ogTree(recap, opts.displayName) : storyTree(recap, opts.displayName)
  const svg = await satori(tree, {
    width,
    height,
    fonts: [
      { name: "DM Sans", data: opts.fonts.regular, weight: 400, style: "normal" },
      { name: "DM Sans", data: opts.fonts.bold, weight: 700, style: "normal" },
    ],
  })
  return new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng()
}
