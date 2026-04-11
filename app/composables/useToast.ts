export function useToast() {
  async function showToast(
    message: string,
    opts: {
      color?: "success" | "danger" | "warning" | "primary"
      duration?: number
      position?: "top" | "bottom" | "middle"
    } = {},
  ) {
    // Dynamic import to avoid SSR issues
    const { toastController } = await import("@ionic/vue")

    const toast = await toastController.create({
      message,
      duration: opts.duration ?? 2000,
      position: opts.position ?? "bottom",
      color: opts.color ?? "primary",
      cssClass: "ai-trip-toast",
    })
    await toast.present()
  }

  async function success(message: string) {
    await showToast(message, { color: "success" })
  }

  async function error(message: string) {
    await showToast(message, { color: "danger", duration: 3000 })
  }

  async function warning(message: string) {
    await showToast(message, { color: "warning" })
  }

  return { showToast, success, error, warning }
}
