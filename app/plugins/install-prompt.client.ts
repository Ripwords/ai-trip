interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}

const isInstallPrompt = (event: Event): event is InstallPromptEvent => "prompt" in event

/** Chrome offers this once, early, and only the event itself can open the install dialog. */
export default defineNuxtPlugin(() => {
  const offer = shallowRef<InstallPromptEvent | null>(null)
  window.addEventListener("beforeinstallprompt", (event) => {
    if (!isInstallPrompt(event)) return
    event.preventDefault()
    offer.value = event
  })
  window.addEventListener("appinstalled", () => (offer.value = null))

  return {
    provide: {
      installApp: {
        available: computed(() => offer.value !== null),
        async open() {
          const event = offer.value
          offer.value = null
          await event?.prompt()
        },
      },
    },
  }
})
