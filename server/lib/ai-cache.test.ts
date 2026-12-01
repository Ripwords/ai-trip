import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const { timeOfDayBucket, layoverTipsCacheKey, formatLayoverDuration } = await import("./ai-cache")

/**
 * Bucket `inputs` in a child process pinned to `tz`.
 *
 * A subprocess is the only honest way to test this: the test runner freezes the
 * process timezone at startup, so mutating `process.env.TZ` in-process silently
 * does nothing and an in-process "timezone independence" test would pass against
 * the very implementation that reads `new Date(...).getHours()`.
 */
function bucketsUnderTimezone(tz: string, inputs: readonly string[]): string[] {
  const modulePath = fileURLToPath(new URL("./ai-cache.ts", import.meta.url))
  const script = `const { timeOfDayBucket } = await import(${JSON.stringify(modulePath)});
process.stdout.write(JSON.stringify(${JSON.stringify(inputs)}.map(timeOfDayBucket)))`
  const out = execFileSync(process.execPath, ["-e", script], {
    env: { ...process.env, TZ: tz },
    encoding: "utf8",
  })
  return JSON.parse(out) as string[]
}

describe("timeOfDayBucket", () => {
  it("reads the wall clock off an offset-carrying local time (the shape production sends)", () => {
    // `deriveFlightFields` exposes exactly this shape as `arrivalTimeLocal`,
    // e.g. "2026-08-16 11:05+07:00" — local at the ARRIVAL airport.
    assert.equal(timeOfDayBucket("2026-08-16 11:05+07:00"), "morning")
    assert.equal(timeOfDayBucket("2026-08-04T03:00:00+08:00"), "night")
    assert.equal(timeOfDayBucket("2026-08-04T14:20:00-05:00"), "afternoon")
    assert.equal(timeOfDayBucket("2026-08-04T21:00:00+0530"), "evening")
  })

  it("buckets a bare local timestamp textually", () => {
    assert.equal(timeOfDayBucket("2026-08-04T03:00:00"), "night")
    assert.equal(timeOfDayBucket("2026-08-04T09:30:00"), "morning")
    assert.equal(timeOfDayBucket("2026-08-04T12:00:00"), "afternoon")
    assert.equal(timeOfDayBucket("2026-08-04T19:45:00"), "evening")
  })

  it("covers every boundary hour exactly once", () => {
    assert.equal(timeOfDayBucket("2026-08-04T00:00:00+07:00"), "night")
    assert.equal(timeOfDayBucket("2026-08-04T05:59:00+07:00"), "night")
    assert.equal(timeOfDayBucket("2026-08-04T06:00:00+07:00"), "morning")
    assert.equal(timeOfDayBucket("2026-08-04T11:59:00+07:00"), "morning")
    assert.equal(timeOfDayBucket("2026-08-04T12:00:00+07:00"), "afternoon")
    assert.equal(timeOfDayBucket("2026-08-04T17:59:00+07:00"), "afternoon")
    assert.equal(timeOfDayBucket("2026-08-04T18:00:00+07:00"), "evening")
    assert.equal(timeOfDayBucket("2026-08-04T23:59:00+07:00"), "evening")
  })

  it("does not move with the server timezone (issue #15)", () => {
    // The old implementation fell through to `new Date(...).getHours()` for every
    // input carrying a designator — which every real caller sends — so these runs
    // disagreed. Vercel is UTC; a dev box usually is not.
    const inputs = [
      "2026-08-16 11:05+07:00",
      "2026-08-04T03:00:00+08:00",
      "2026-08-04T19:45:00",
      "2026-08-04T23:30:00-03:00",
    ] as const
    const expected = ["morning", "night", "evening", "evening"]
    for (const tz of ["UTC", "Asia/Singapore", "America/Los_Angeles", "Pacific/Kiritimati"]) {
      assert.deepEqual(bucketsUnderTimezone(tz, inputs), expected, `bucket changed under TZ=${tz}`)
    }
  })

  it("refuses to guess a local clock from a bare UTC instant", () => {
    // `flights.arrivalTime` is `timestamp with timezone` and serialises with `Z`.
    // A UTC instant alone cannot say what the airport clock read, and guessing
    // (the old behaviour) cached a wrong bucket for 30 days.
    assert.equal(timeOfDayBucket("2026-08-04T03:00:00Z"), "unknown")
    assert.equal(timeOfDayBucket("2026-08-03T19:00:00.000Z"), "unknown")
  })

  it("returns unknown for null or unparseable input", () => {
    assert.equal(timeOfDayBucket(null), "unknown")
    assert.equal(timeOfDayBucket(undefined), "unknown")
    assert.equal(timeOfDayBucket("not a date"), "unknown")
    assert.equal(timeOfDayBucket("2026-08-04T99:00:00+07:00"), "unknown")
  })
})

describe("formatLayoverDuration", () => {
  it("never reports a sub-hour layover as 0 hours (issue #15)", () => {
    assert.equal(formatLayoverDuration(45), "45-minute")
    assert.equal(formatLayoverDuration(59), "59-minute")
  })

  it("reports whole hours plainly", () => {
    assert.equal(formatLayoverDuration(60), "1-hour")
    assert.equal(formatLayoverDuration(360), "6-hour")
  })

  it("keeps the minutes on a mixed duration", () => {
    assert.equal(formatLayoverDuration(179), "2-hour 59-minute")
    assert.equal(formatLayoverDuration(390), "6-hour 30-minute")
  })
})

describe("layoverTipsCacheKey", () => {
  it("distinguishes arrivals at different times of day (issue #15)", () => {
    assert.notEqual(
      layoverTipsCacheKey("SIN", 360, "visa_free", "night"),
      layoverTipsCacheKey("SIN", 360, "visa_free", "afternoon"),
    )
  })

  it("is stable for the same inputs", () => {
    assert.equal(
      layoverTipsCacheKey("SIN", 360, "visa_free", "night"),
      layoverTipsCacheKey("SIN", 360, "visa_free", "night"),
    )
  })

  it("still distinguishes airport, duration and visa status", () => {
    const base = layoverTipsCacheKey("SIN", 360, "visa_free", "night")
    assert.notEqual(base, layoverTipsCacheKey("HND", 360, "visa_free", "night"))
    assert.notEqual(base, layoverTipsCacheKey("SIN", 420, "visa_free", "night"))
    assert.notEqual(base, layoverTipsCacheKey("SIN", 360, "visa_required", "night"))
  })

  it("keys short layovers apart from long ones instead of rounding them together", () => {
    // 45min and 6h both used to floor into a key that lost the distinction the
    // prompt's "under 3 hours" rule depends on.
    assert.notEqual(
      layoverTipsCacheKey("SIN", 45, "visa_free", "night"),
      layoverTipsCacheKey("SIN", 360, "visa_free", "night"),
    )
    assert.notEqual(
      layoverTipsCacheKey("SIN", 179, "visa_free", "night"),
      layoverTipsCacheKey("SIN", 180, "visa_free", "night"),
    )
  })

  it("buckets near-identical durations together so two travellers on one flight still hit", () => {
    assert.equal(
      layoverTipsCacheKey("SIN", 365, "visa_free", "night"),
      layoverTipsCacheKey("SIN", 372, "visa_free", "night"),
    )
  })
})
