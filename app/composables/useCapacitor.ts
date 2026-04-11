import { Capacitor } from "@capacitor/core"

export function useCapacitor() {
  const isNative = Capacitor.isNativePlatform()
  const platform = Capacitor.getPlatform() as "ios" | "android" | "web"
  return { isNative, platform }
}
