import { Capacitor } from "@capacitor/core"
import { LocalNotifications } from "@capacitor/local-notifications"

export function useFlightAlerts() {
  async function scheduleFlightReminder(flight: {
    id: string
    flightNumber: string
    departureAirport: string | null
    arrivalAirport: string | null
    departureTime: string | null
  }) {
    if (!Capacitor.isNativePlatform() || !flight.departureTime) return

    const permission = await LocalNotifications.requestPermissions()
    if (permission.display !== "granted") return

    const departureDate = new Date(flight.departureTime)
    const reminderDate = new Date(departureDate.getTime() - 3 * 60 * 60 * 1000)

    if (reminderDate <= new Date()) return

    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashStringToInt(flight.id),
          title: `Flight ${flight.flightNumber} in 3 hours`,
          body: `${flight.departureAirport ?? "?"} → ${flight.arrivalAirport ?? "?"}`,
          schedule: { at: reminderDate },
          extra: { flightId: flight.id },
        },
      ],
    })
  }

  async function cancelFlightReminder(flightId: string) {
    if (!Capacitor.isNativePlatform()) return
    await LocalNotifications.cancel({
      notifications: [{ id: hashStringToInt(flightId) }],
    })
  }

  return { scheduleFlightReminder, cancelFlightReminder }
}

function hashStringToInt(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return Math.abs(hash)
}
