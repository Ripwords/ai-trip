export interface PausableTimer {
  pause: () => void
  resume: () => void
  cancel: () => void
}

export function pausableTimer(ms: number, onDone: () => void): PausableTimer {
  let left = ms
  let startedAt = 0
  let running: ReturnType<typeof setTimeout> | null = null
  let finished = false

  function resume() {
    if (finished || running) return
    startedAt = Date.now()
    running = setTimeout(() => {
      running = null
      finished = true
      onDone()
    }, left)
  }

  function pause() {
    if (!running) return
    clearTimeout(running)
    running = null
    left = Math.max(0, left - (Date.now() - startedAt))
  }

  function cancel() {
    pause()
    finished = true
  }

  resume()
  return { pause, resume, cancel }
}
