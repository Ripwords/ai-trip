export const DISMISS_REASONS = ["too far", "too expensive", "doesn't suit us"] as const
export type DismissReason = (typeof DISMISS_REASONS)[number]
