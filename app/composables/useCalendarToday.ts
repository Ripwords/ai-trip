import { onMounted as vueOnMounted, ref, type Ref } from "vue"
import { todayCalendarDate } from "../utils/calendar-date"
import { useEveryMinute } from "./useEveryMinute"

interface CalendarTodayOptions {
  /** Whether this render must match server-rendered markup. Defaults to Nuxt's own flag. */
  hydrating?: boolean
  now?: () => Date
  onMounted?: (fn: () => void) => void
  everyMinute?: (fn: () => void) => void
}

/**
 * Today as the viewer's own `YYYY-MM-DD`, reactive.
 *
 * The server does not know the viewer's zone, so during SSR and hydration this
 * holds the UTC date — the same string on both sides, so the markup matches —
 * and switches to the viewer's date once mounted. After a client-side
 * navigation there is no server markup to match, so it starts on the viewer's
 * date. It moves on by itself when the page stays open past midnight.
 */
export function useCalendarToday(options: CalendarTodayOptions = {}): Ref<string> {
  const now = options.now ?? (() => new Date())
  const hydrating =
    options.hydrating ??
    (import.meta.server || (import.meta.client && useNuxtApp().isHydrating === true))
  const today = ref(hydrating ? now().toISOString().slice(0, 10) : todayCalendarDate(now()))
  const update = () => {
    today.value = todayCalendarDate(now())
  }
  if (hydrating) (options.onMounted ?? vueOnMounted)(update)
  const everyMinute = options.everyMinute ?? useEveryMinute
  everyMinute(update)
  return today
}
