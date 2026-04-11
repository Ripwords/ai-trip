import { Capacitor } from "@capacitor/core"

export default defineNuxtPlugin(() => {
  if (!Capacitor.isNativePlatform()) return

  import("@capacitor/splash-screen").then(({ SplashScreen }) => {
    SplashScreen.hide({ fadeOutDuration: 300 })
  })
})
