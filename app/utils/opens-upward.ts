interface Placement {
  opener: { top: number; bottom: number }
  panelHeight: number
  /** The part of the window that fixed bars leave free. */
  top: number
  bottom: number
}

export function opensUpward({ opener, panelHeight, top, bottom }: Placement): boolean {
  return opener.bottom + panelHeight > bottom && opener.top - panelHeight >= top
}
