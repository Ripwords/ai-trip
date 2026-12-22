import { remind } from "../lib/push"
import { mutedKinds, nearbyFlights, peopleWithDevices, upcomingTrips } from "../lib/reminder-data"
import { remindersFor } from "../lib/reminders"

/** The whole job has a minute, and one slow phone can hold up its own batch for five seconds. */
const AT_ONCE = 10

export default defineTask({
  meta: {
    name: "send-reminders",
    description: "Notify people about trips and flights that are coming up",
  },
  async run() {
    const today = new Date().toISOString().slice(0, 10)
    let sent = 0
    async function remindOne(userId: string) {
      try {
        const [muted, trips, flights] = await Promise.all([
          mutedKinds(userId),
          upcomingTrips(userId, today),
          nearbyFlights(userId, today),
        ])
        for (const { key, kind, payload } of remindersFor({ today, trips, flights, muted })) {
          if (await remind(userId, key, kind, payload)) sent++
        }
      } catch (error) {
        console.error("[reminders] One person's reminders failed:", error)
      }
    }
    const people = await peopleWithDevices()
    for (let i = 0; i < people.length; i += AT_ONCE)
      await Promise.all(people.slice(i, i + AT_ONCE).map(remindOne))
    console.log(`[reminders] Sent ${sent} reminder(s)`)
    return { result: { sent } }
  },
})
