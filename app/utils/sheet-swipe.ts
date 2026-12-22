const SLOP_PX = 8
const PULL_PX = 120
const PULL_SHARE = 0.35
const FLICK_MIN_PX = 40
const FLICK_PX_PER_MS = 0.5

/** Whether a touch that has moved this far is pulling the sheet down. */
export function swipeIntent(dx: number, dy: number): "undecided" | "drag" | "ignore" {
  if (Math.hypot(dx, dy) < SLOP_PX) return "undecided"
  return dy > Math.abs(dx) ? "drag" : "ignore"
}

export function endsClosed(pull: { distance: number; ms: number; height: number }): boolean {
  if (pull.distance >= Math.min(PULL_PX, pull.height * PULL_SHARE)) return true
  return pull.distance >= FLICK_MIN_PX && pull.distance / Math.max(pull.ms, 1) >= FLICK_PX_PER_MS
}
