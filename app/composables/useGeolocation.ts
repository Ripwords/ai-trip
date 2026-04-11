import { Capacitor } from "@capacitor/core"
import { Geolocation } from "@capacitor/geolocation"

export function useGeolocation() {
  const position = ref<{ lat: number; lng: number } | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function getCurrentPosition() {
    loading.value = true
    error.value = null

    try {
      if (Capacitor.isNativePlatform()) {
        const permission = await Geolocation.requestPermissions()
        if (permission.location !== "granted") {
          error.value = "Location permission denied"
          return null
        }
      }

      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true })
      position.value = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
      }
      return position.value
    } catch (e) {
      error.value = e instanceof Error ? e.message : "Failed to get location"
      return null
    } finally {
      loading.value = false
    }
  }

  return { position, loading, error, getCurrentPosition }
}
