type Link = { title: string; url: string }

/**
 * Hands a link over the way the device does it: the phone's share sheet when
 * there is one, the clipboard otherwise. "blocked" means the page has to show
 * the link itself.
 */
export async function sendLink(
  link: Link,
  via: { share?: (link: Link) => Promise<void>; copy: (url: string) => Promise<boolean> },
): Promise<"shared" | "cancelled" | "copied" | "blocked"> {
  if (via.share) {
    try {
      await via.share(link)
      return "shared"
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") return "cancelled"
    }
  }
  return (await via.copy(link.url)) ? "copied" : "blocked"
}

/** A computer's share sheet is a detour from the clipboard, so only touch devices use theirs. */
export function deviceShare(): ((link: Link) => Promise<void>) | undefined {
  if (typeof navigator.share !== "function") return undefined
  if (!window.matchMedia("(pointer: coarse)").matches) return undefined
  return (link) => navigator.share(link)
}
