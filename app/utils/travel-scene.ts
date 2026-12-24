import { countryByAlpha2 } from "#shared/utils/countries"

export const SCENE_KINDS = ["coast", "peaks", "desert", "city", "rail", "sky"] as const
export type SceneKind = (typeof SCENE_KINDS)[number]

export const COUNTRY_SCENES = {
  coast:
    "AG AU BB BR BS CR CU CV CY DO ES FJ GR HR ID IT JM LC LK MT MU MV MX PH PT SC TH VN".split(
      " ",
    ),
  peaks: "AD AM AR AT BO BT CA CH CL EC GE IS KG LI ME NO NP NZ PE SI SK TJ".split(" "),
  desert: "AE BH DZ EG IQ IR JO KW LY MA ML MR NA NE OM QA SA SD TD TM TN UZ".split(" "),
  rail: "JP KR TW".split(" "),
} satisfies Partial<Record<SceneKind, string[]>>

const sceneByCountry = new Map(
  Object.entries(COUNTRY_SCENES).flatMap(([kind, codes]) =>
    codes.map((code) => [code, kind as keyof typeof COUNTRY_SCENES] as const),
  ),
)

export function sceneForCountry(countryCode: string | null | undefined): SceneKind {
  if (!countryCode) return "rail"
  const listed = sceneByCountry.get(countryCode)
  if (listed) return listed
  return countryByAlpha2.get(countryCode)?.region === "Oceania" ? "coast" : "city"
}

export type Pen = Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">

interface SceneSize {
  width: number
  height: number
  dark: boolean
}

export interface Scene {
  /** Everything that stands still. Paint once and keep. */
  paintBackdrop: (pen: Pen) => void
  /** Everything that moves, at `t` seconds, over the backdrop. */
  paintFrame: (pen: Pen, t: number) => void
}

const SKIES: Record<SceneKind, { day: string[]; night: string[] }> = {
  coast: {
    day: ["#b9dce6", "#d6e9e6", "#fbecd2", "#fcd3ab"],
    night: ["#1d1713", "#38241b", "#71402a", "#c46d3f"],
  },
  peaks: {
    day: ["#bcdbe5", "#d9e9e6", "#fbf0dc", "#fde0c4"],
    night: ["#1b1613", "#2e2019", "#5b3726", "#a2603f"],
  },
  desert: {
    day: ["#f0e2c8", "#f8e3bf", "#fcd6a2", "#f8b67c"],
    night: ["#1e1712", "#3d2519", "#7d4326", "#cf7a42"],
  },
  city: {
    day: ["#c9dfe5", "#e9e8dd", "#fde0c5", "#f9bd95"],
    night: ["#1c1613", "#35221b", "#6d3b2b", "#bd6844"],
  },
  rail: {
    day: ["#bfdde5", "#e0ebe3", "#fdeace", "#fbcaa0"],
    night: ["#1d1713", "#3a251b", "#784329", "#cc7746"],
  },
  sky: {
    day: ["#94c6d8", "#b6d9e2", "#dcebe5", "#fdeed6"],
    night: ["#1a1512", "#2d1f19", "#5a3626", "#a9633f"],
  },
}

const DAY = {
  sun: "#fff6da",
  halo: "#fee3b0",
  cloud: "#fffdf7",
  cloudShade: "#f3e4d1",
  far: "#d2c3b0",
  mid: "#ab9785",
  near: "#6b5a4c",
  window: "#fdebc6",
  sea: ["#96cbd0", "#6bb1ba", "#4a97a3"],
  glint: "#fff3d6",
  shore: "#f0d8ae",
  ridge: ["#b9cdc4", "#8fb09c", "#5f8a70"],
  snow: "#fffaf0",
  pine: "#3f6650",
  dune: ["#f0c48c", "#e2a869", "#c98a4d"],
  duneShade: "#b97a42",
}
const NIGHT: typeof DAY = {
  sun: "#fbe6bd",
  halo: "#c98a58",
  cloud: "#7d5442",
  cloudShade: "#5a3c30",
  far: "#6b4432",
  mid: "#442d23",
  near: "#241a15",
  window: "#ffc679",
  sea: ["#6e432f", "#442c21", "#2a1e18"],
  glint: "#f7bd84",
  shore: "#1f1713",
  ridge: ["#6f4735", "#4a3026", "#2d201a"],
  snow: "#d9ab88",
  pine: "#1c1512",
  dune: ["#8a5232", "#603a26", "#3a261b"],
  duneShade: "#2a1d16",
}

const PLANE = [
  "TT..........................",
  "TTT.........................",
  "TTTT........................",
  "TTTTT.......................",
  ".WWWWWWWWWWWWWWWWWWWWWW.....",
  "WWWWWWWWWWWWWWWWWWWWWWWWW...",
  "WWWgWgWgWgWgWgWgWgWgWWggWW..",
  ".WWWWWWWWWWWWWWWWWWWWWWWWWW.",
  "..SSSSSSSSwwwwwwSSSSSSSSSS..",
  ".........wwwwww.............",
  "........wwwww...............",
  ".......wwww.................",
]
const CAMEL = [
  "........hh.",
  "...h....hhh",
  "..hhh...h..",
  ".hhhhh.hh..",
  "hhhhhhhhh..",
  "h.hhhhhh...",
  "..h.h.h.h..",
]
const CAMEL_STEPS = ["..h.h.h.h..", "...hh..hh.."]
const BOAT = [
  "....s....",
  "....ss...",
  "...sss...",
  "..ssss.s.",
  ".sssss.ss",
  "....h....",
  "hhhhhhhhh",
  ".hhhhhhh.",
]
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/** Pixel-art scenery drawn to fit any size. The subject sits right of centre, where cards have no text. */
export function createScene(kind: SceneKind, { width, height, dark }: SceneSize): Scene {
  const c = dark ? NIGHT : DAY
  const sky = SKIES[kind][dark ? "night" : "day"]
  const unit = height / 100
  const focus = Math.round(width * 0.62)
  const spriteScale = height >= 100 ? 2 : 1

  let pen: Pen
  let seed = 1

  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    pen.fillStyle = color
    pen.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  function disc(x: number, y: number, r: number, color: string) {
    const radius = Math.round(r)
    for (let i = -radius; i <= radius; i++) {
      const half = Math.round(Math.sqrt(radius * radius - i * i))
      rect(x - half, y + i, half * 2 + 1, 1, color)
    }
  }
  function sprite(
    rows: string[],
    x: number,
    y: number,
    scale: number,
    ink: Record<string, string>,
  ) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const color = ink[row[i]!]
        if (color) rect(Math.round(x) + i * scale, Math.round(y) + j * scale, scale, scale, color)
      }
    })
  }
  function paintSky() {
    for (let y = 0; y < height; y++) {
      const position = (y / height) * (sky.length - 1)
      const step = Math.floor(position)
      rect(0, y, width, 1, sky[step]!)
      for (let x = 0; x < width; x++) {
        if ((DITHER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16 < position - step) {
          rect(x, y, 1, 1, sky[step + 1]!)
        }
      }
    }
  }
  function sun(x: number, y: number, r: number) {
    for (let i = -r - 4; i <= r + 4; i++) {
      const half = Math.round(Math.sqrt((r + 4) ** 2 - i * i))
      for (let a = -half; a <= half; a++) {
        if ((a + i) % 2 === 0) rect(x + a, y + i, 1, 1, c.halo)
      }
    }
    disc(x, y, r, c.sun)
  }
  function cloud(x: number, y: number, size: number) {
    rect(x, y, size, 2, c.cloudShade)
    rect(x + size * 0.12, y - 2, size * 0.7, 2, c.cloud)
    rect(x + size * 0.28, y - 4, size * 0.34, 2, c.cloud)
  }
  function driftingClouds(t: number, count: number, top: number, spread: number) {
    const span = width + 80
    for (let i = 0; i < count; i++) {
      const x = ((i * 97 + 40 + t * (1.5 + (i % 3))) % span) - 50
      cloud(x, top + ((i * 37) % 10) * 0.1 * spread, (18 + ((i * 13) % 16)) * Math.max(0.8, unit))
    }
  }
  function stars(t: number, bottom: number) {
    for (let i = 0; i < width / 14; i++) {
      const bright = Math.sin(t * 1.6 + i * 2.4) > -0.2
      rect((i * 47 + 11) % width, 3 + ((i * 29) % bottom), 1, 1, bright ? c.sun : c.halo)
    }
  }
  function skyLife(t: number) {
    if (dark) stars(t, 34 * unit)
    else driftingClouds(t, 4, 12 * unit, 22 * unit)
  }
  /** Zigzag mountains. Peaks above `snowLine` are capped. */
  function ridge(base: number, tall: number, period: number, color: string, snowLine = -1) {
    const shift = random() * period
    let jitter = 0
    for (let x = 0; x < width; x++) {
      const wave = (p: number, o: number) => Math.abs((((x + o) / p) % 1) * 2 - 1)
      jitter = Math.max(-2, Math.min(2, jitter + (random() - 0.5) * 1.6))
      const top = Math.round(
        base - tall * (0.84 * wave(period, shift) + 0.16 * wave(period * 0.41, shift * 2)) + jitter,
      )
      rect(x, top, 1, height - top, color)
      if (top < snowLine) {
        const depth = (snowLine - top) * 0.6 + (x % 5 < 2 ? 2 : 0)
        rect(x, top, 1, Math.max(1, depth), c.snow)
      }
    }
  }
  function pine(x: number, y: number, h: number) {
    for (let i = 0; i < h; i++) {
      const half = Math.round((i / h) * h * 0.26 + (i % 4) * 0.4)
      rect(x - half, y - h + i, half * 2 + 1, 1, c.pine)
    }
  }
  function skyline(base: number, tall: number, color: string, lit: number) {
    for (let x = 0; x < width;) {
      const w = Math.round((6 + random() * 9) * Math.max(0.8, unit))
      const lift = random() * tall * (1 - Math.min(0.75, Math.abs(x - focus) / width))
      const top = Math.round(base - lift)
      rect(x, top, w, height - top, color)
      if (random() < 0.3) rect(x + w / 2, top - 5 * unit, 1, 5 * unit, color)
      for (let a = x + 2; a < x + w - 1; a += 3) {
        for (let b = top + 3; b < height; b += 4) {
          if (random() < lit) rect(a, b, 1, 2, c.window)
        }
      }
      x += w + (random() < 0.3 ? 1 : 0)
    }
  }
  function palm(x: number, y: number, h: number) {
    const lean = (i: number) => Math.round(x - (i / h) ** 2 * h * 0.22)
    for (let i = 0; i < h; i++) rect(lean(i), y - i, i < h * 0.3 ? 3 : 2, 1, c.near)
    const topX = lean(h)
    const reach = h * 0.42
    for (const [direction, rise] of [
      [-1, 0.5],
      [1, 0.5],
      [-0.75, 1.1],
      [0.75, 1.1],
      [-0.9, -0.1],
      [0.9, -0.1],
    ] as const) {
      for (let i = 0; i <= reach; i++) {
        const p = i / reach
        rect(
          topX + direction * i,
          y - h - rise * reach * 0.6 * p + reach * 0.9 * p * p,
          1,
          2,
          c.near,
        )
      }
    }
  }
  const duneTop = (x: number, layer: number) =>
    height * (0.62 + layer * 0.13) -
    9 * unit * Math.sin(x / (34 + layer * 9) / Math.max(0.7, unit) + layer * 2.1) -
    4 * unit * Math.sin(x / (15 + layer * 6) / Math.max(0.7, unit) + layer)

  const seaTop = Math.round(height * 0.6)
  const deck = Math.round(height * 0.72)

  const scenes: Record<SceneKind, Scene> = {
    coast: {
      paintBackdrop() {
        sun(focus, seaTop - 9 * unit, Math.round(12 * unit))
        const far = width * 0.3
        for (let x = 0; x < far; x++) {
          const h = 11 * unit * Math.sin((x / far) * Math.PI) + (x % 7 < 3 ? 1 : 0)
          rect(width - far + x, seaTop - h, 1, h, c.far)
        }
        c.sea.forEach((color, i) => {
          const top = seaTop + (i * (height - seaTop)) / 3
          rect(0, top, width, height - top, color)
        })
        for (let x = 0; x < width; x++) {
          const top = height * 0.98 - ((x / width) ** 3 * 20 + 3 * Math.sin(x / 23)) * unit
          rect(x, top, 1, height - top + 1, c.shore)
        }
        palm(width * 0.92, height * 0.9, 52 * unit)
        palm(width * 0.84, height * 0.94, 38 * unit)
      },
      paintFrame(_, t) {
        skyLife(t)
        for (let i = 0; i < 9; i++) {
          const y = seaTop + 2 + i * 2.6 * unit
          const w = (15 - i) * unit * (0.6 + 0.4 * Math.sin(t * 1.4 + i * 1.9))
          rect(focus - w / 2 + Math.sin(t + i) * 2, y, w, 1, c.glint)
        }
        for (let i = 0; i < width / 26; i++) {
          const x = (i * 61 + t * 2) % width
          rect(x, seaTop + 5 + ((i * 17) % Math.round(24 * unit)), 5, 1, c.sea[0]!)
        }
        const x = width * 0.42 + ((t * 1.5) % (width * 0.4))
        const bob = Math.round(Math.sin(t * 1.3))
        sprite(BOAT, x, seaTop + 6 * unit - 8 * spriteScale + bob, spriteScale, {
          s: c.snow,
          h: "#c34800",
        })
      },
    },
    peaks: {
      paintBackdrop() {
        sun(Math.round(focus - 22 * unit), 28 * unit, Math.round(9 * unit))
        ridge(height * 0.74, 50 * unit, 96 * unit, c.ridge[0]!, height * 0.44)
        ridge(height * 0.84, 34 * unit, 66 * unit, c.ridge[1]!)
        ridge(height * 0.95, 14 * unit, 80 * unit, c.ridge[2]!)
        for (let x = 0; x < width; x += 3 + random() * 9) {
          pine(x, height + 2, (12 + random() * 16) * unit)
        }
      },
      paintFrame(_, t) {
        skyLife(t)
        for (let i = 0; i < 4; i++) {
          const x = ((i * 89 + t * 2) % (width + 90)) - 60
          cloud(x, (54 + i * 5) * unit, 44 * unit)
        }
      },
    },
    desert: {
      paintBackdrop() {
        sun(focus, 42 * unit, Math.round(16 * unit))
        c.dune.forEach((color, layer) => {
          for (let x = 0; x < width; x++) {
            const top = duneTop(x, layer)
            rect(x, top, 1, height - top + 1, color)
            const fall = (duneTop(x + 1, layer) - top) / Math.max(0.7, unit)
            if (fall > 0) {
              rect(
                x,
                top + 1,
                1,
                Math.min(1, fall * 4) * 8 * unit,
                c.dune[layer + 1] ?? c.duneShade,
              )
            }
          }
        })
      },
      paintFrame(_, t) {
        if (dark) stars(t, 34 * unit)
        else driftingClouds(t, 2, 12 * unit, 14 * unit)
        const lead = (width * 0.75 + t * 2.5) % (width + 90)
        for (let i = 0; i < 3; i++) {
          const x = Math.round(lead - i * 17 * spriteScale - 10)
          const step = CAMEL_STEPS[Math.floor(t * 2.5 + i) % 2]!
          const y = duneTop(x + 5 * spriteScale, 1) - 6 * spriteScale
          sprite([...CAMEL.slice(0, -1), step], x, y, spriteScale, { h: c.near })
        }
      },
    },
    city: {
      paintBackdrop() {
        sun(Math.round(focus + 26 * unit), 34 * unit, Math.round(11 * unit))
        skyline(height * 0.78, 48 * unit, c.far, dark ? 0.3 : 0.2)
        skyline(height * 0.88, 40 * unit, c.mid, dark ? 0.36 : 0.22)
        skyline(height * 0.98, 20 * unit, c.near, dark ? 0.4 : 0.2)
      },
      paintFrame(_, t) {
        skyLife(t)
        const x = ((width * 0.5 + t * 6) % (width + 60)) - 30
        rect(x - 14, 14 * unit, 12, 1, c.cloud)
        rect(x, 14 * unit - 1, 5, 2, dark ? c.sun : c.near)
        if (Math.sin(t * 5) > 0) rect(x + 5, 14 * unit - 1, 1, 1, "#fb7339")
      },
    },
    rail: {
      paintBackdrop() {
        sun(Math.round(focus + 20 * unit), 34 * unit, Math.round(12 * unit))
        ridge(height * 0.7, 42 * unit, 120 * unit, c.ridge[0]!, height * 0.42)
        ridge(height * 0.8, 20 * unit, 74 * unit, c.ridge[1]!)
        ridge(height * 0.96, 9 * unit, 60 * unit, c.ridge[2]!)
        rect(0, deck, width, 3 * unit, c.near)
        const bay = Math.round(26 * unit)
        for (let x = 0; x < width; x += bay) {
          rect(x, deck, 3 * unit, height - deck, c.near)
          for (let i = 0; i < bay; i++) {
            const drop = 7 * unit * (Math.abs(i / bay - 0.55) * 2) ** 2
            rect(x + i, deck + 2 * unit, 1, 1 + drop, c.near)
          }
        }
      },
      paintFrame(_, t) {
        skyLife(t)
        const h = Math.round(11 * unit)
        const top = deck - h
        const car = Math.round(40 * unit)
        const nose = Math.round(16 * unit)
        const length = car * 5 + nose
        const front = Math.round((width * 0.86 + t * 26) % (width + length))
        for (let i = 0; i < 5; i++) {
          const x = front - nose - car * (i + 1)
          rect(x, top, car - 1, h, c.snow)
          rect(x, top + h * 0.68, car, 2 * unit, "#da5202")
          for (let a = x + 3; a < x + car - 4; a += 5) rect(a, top + 2 * unit, 3, 3 * unit, c.near)
        }
        for (let i = 0; i < nose; i++) {
          const slope = (i / nose) ** 1.7 * h * 0.75
          rect(front - nose + i, top + slope, 1, h - slope, c.snow)
          if (slope < h * 0.6) rect(front - nose + i, top + h * 0.68, 1, 2 * unit, "#da5202")
          if (i > nose * 0.35 && i < nose * 0.62) {
            rect(front - nose + i, top + slope + 1, 1, 2 * unit, c.near)
          }
        }
      },
    },
    sky: {
      paintBackdrop() {
        sun(Math.round(width * 0.88), 50 * unit, Math.round(10 * unit))
      },
      paintFrame(_, t) {
        if (dark) stars(t, 60 * unit)
        for (let i = 0; i < width / 34 + 3; i++) {
          const x = width + 40 - ((i * 53 + t * 5) % (width + 90))
          cloud(x, (24 + ((i * 31) % 40)) * unit, (16 + ((i * 7) % 14)) * unit)
        }
        const x = focus - 14 * spriteScale + Math.sin(t * 0.35) * 8
        const y = height * 0.42 - 6 * spriteScale + Math.sin(t * 0.8) * 2
        for (let i = 0; i < 34 * unit; i++) {
          if ((i + Math.floor(t * 8)) % 7 < 5) rect(x - 2 - i, y + 6 * spriteScale, 1, 1, c.cloud)
        }
        sprite(PLANE, x, y, spriteScale, {
          T: "#da5202",
          W: c.snow,
          S: c.far,
          w: c.mid,
          g: c.near,
        })
        for (let layer = 0; layer < 2; layer++) {
          const color = layer ? c.cloud : c.cloudShade
          const size = (13 + layer * 3) * unit
          const span = width + size * 4
          for (let i = 0; i < span / size; i++) {
            const lift = ((i * 5) % 4) * 2 * unit
            const at = (i * size - t * (4 + layer * 5)) % span
            disc(
              ((at + span) % span) - size * 2,
              height * (0.93 + layer * 0.09) - lift,
              size,
              color,
            )
          }
        }
      },
    },
  }

  const paint = (target: Pen, draw: () => void) => {
    pen = target
    seed = 77
    draw()
  }
  return {
    paintBackdrop: (target) =>
      paint(target, () => {
        paintSky()
        scenes[kind].paintBackdrop(target)
      }),
    paintFrame: (target, t) => paint(target, () => scenes[kind].paintFrame(target, t)),
  }
}
