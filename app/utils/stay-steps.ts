export type StayStepsResult = "saved" | "unchanged" | "partial"

/** Runs the writes of one stay change, putting the earlier ones back if a later one fails. */
export async function runStaySteps<T>(
  steps: T[],
  run: (step: T) => Promise<unknown>,
  rollBack: () => Promise<unknown>,
): Promise<StayStepsResult> {
  let done = 0
  try {
    for (const step of steps) {
      await run(step)
      done++
    }
    return "saved"
  } catch (e: unknown) {
    console.error("Failed to change the stay:", e)
  }
  if (done === 0) return "unchanged"
  try {
    await rollBack()
    return "unchanged"
  } catch (e: unknown) {
    console.error("Failed to put the stay back:", e)
    return "partial"
  }
}
