import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"

export function useNativeShare() {
  async function share(opts: { title: string; text?: string; url: string }) {
    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: opts.title,
        text: opts.text,
        url: opts.url,
        dialogTitle: opts.title,
      })
    } else {
      // Web fallback: copy to clipboard
      await navigator.clipboard.writeText(opts.url)
    }
  }

  return { share }
}
