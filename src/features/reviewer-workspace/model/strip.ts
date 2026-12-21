/** A card's width, which no content changes. */
export const CARD_WIDTH = 200;
/** A card's inside padding, which its `px-3` is, and its border, in px a side. */
export const CARD_PADDING = 12;
export const CARD_BORDER = 1;
/** The width a card's strip has: the card less its padding and border on both sides. */
export const STRIP_WIDTH = CARD_WIDTH - 2 * (CARD_PADDING + CARD_BORDER);
/** The widest a tick is drawn, in px. */
export const TICK_MAX = 3;
/** The gap between ticks, in px. */
export const TICK_GAP = 1;

/**
 * The width of one tick in every strip of a frame: the widest a tick goes,
 * or less where the frame's largest table would not fit `stripWidth`, and
 * never under 1px (a strip past that clips). A strip's length then shows its
 * column count.
 */
export function tickWidthOf(maxColumns: number, stripWidth: number) {
  if (maxColumns <= 0) return TICK_MAX;
  return Math.max(1, Math.min(TICK_MAX, (stripWidth - (maxColumns - 1) * TICK_GAP) / maxColumns));
}
