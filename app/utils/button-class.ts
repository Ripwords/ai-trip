export type ButtonLook = "primary" | "secondary" | "quiet" | "danger" | "quiet-danger"

const BASE =
  "relative inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-center text-sm font-medium transition focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress"

const LOOKS: Record<ButtonLook, string> = {
  primary: "bg-cta text-white hover:bg-cta-hover active:bg-cta-hover",
  secondary: "border border-sand-300 bg-white text-sand-800 hover:bg-sand-50 active:bg-sand-100",
  quiet: "text-sand-700 hover:bg-sand-100 active:bg-sand-200",
  danger: "bg-red-600 text-white hover:bg-red-800 active:bg-red-900",
  "quiet-danger": "text-red-700 hover:bg-red-50 active:bg-red-50",
}

export function buttonClass(
  look: ButtonLook,
  options: { iconOnly?: boolean; block?: boolean } = {},
): string {
  const size = options.iconOnly ? "size-11 shrink-0" : "px-4 py-2"
  return [BASE, size, LOOKS[look], options.block ? "w-full" : ""].filter(Boolean).join(" ")
}
