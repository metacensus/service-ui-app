import type { PropCitation, VoteSigned } from "@metacensus/library-api";

/**
 * Votes' spans over a statement. Ranges are half-open [start, end) and may start at index 0.
 */
export function parseStatementCitation(
  value: unknown
): PropCitation | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (!("start" in value) || !("end" in value)) return undefined;

  const { start, end } = value;
  if (
    typeof start !== "number" ||
    typeof end !== "number" ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start
  ) {
    return undefined;
  }

  return { start, end };
}

export function citationsFromVotes(votes: readonly VoteSigned[]): PropCitation[] {
  return votes
    .flatMap((vote) => vote.content?.citations ?? [])
    .flatMap((citation) => {
      const parsed = parseStatementCitation(citation);
      return parsed ? [parsed] : [];
    });
}

/**
 * Character offsets of the current selection within the element's text
 * content, clipped to the element: a drag often runs past its edge. A drag
 * released outside the element is cut at the point the pointer left on,
 * clamped to the element's box, since the browser moves the selection's end
 * to wherever it leaves the page.
 */
export function selectionOffsetsWithin({
  element,
  release,
}: {
  element: HTMLElement;
  release?: { x: number; y: number };
}): PropCitation | undefined {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return undefined;

  const selected = releasedWithin(element, selection, release) ?? selection.getRangeAt(0);
  if (!selected.intersectsNode(element)) return undefined;

  const within = document.createRange();
  within.selectNodeContents(element);
  if (selected.compareBoundaryPoints(Range.START_TO_START, within) > 0) {
    within.setStart(selected.startContainer, selected.startOffset);
  }
  if (selected.compareBoundaryPoints(Range.END_TO_END, within) < 0) {
    within.setEnd(selected.endContainer, selected.endOffset);
  }

  const preceding = document.createRange();
  preceding.selectNodeContents(element);
  preceding.setEnd(within.startContainer, within.startOffset);
  const start = preceding.toString().length;
  return parseStatementCitation({ start, end: start + within.toString().length });
}

/** The range from where the press began to the release point, clamped into the element's box. */
function releasedWithin(
  element: HTMLElement,
  selection: Selection,
  release: { x: number; y: number } | undefined
): Range | undefined {
  const { anchorNode, anchorOffset } = selection;
  if (!release || !anchorNode || !element.contains(anchorNode)) return undefined;

  const box = element.getBoundingClientRect();
  const inside =
    release.x >= box.left && release.x <= box.right && release.y >= box.top && release.y <= box.bottom;
  if (inside) return undefined;

  const x = Math.min(Math.max(release.x, box.left + 1), box.right - 1);
  const y = Math.min(Math.max(release.y, box.top + 1), box.bottom - 1);
  const caret = caretAt(x, y);
  if (!caret || !element.contains(caret.node)) return undefined;

  const range = document.createRange();
  range.setStart(anchorNode, anchorOffset);
  range.setEnd(anchorNode, anchorOffset);
  if (range.comparePoint(caret.node, caret.offset) < 0) range.setStart(caret.node, caret.offset);
  else range.setEnd(caret.node, caret.offset);
  return range;
}

function caretAt(x: number, y: number): { node: Node; offset: number } | undefined {
  const position = document.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : undefined;
}

/** Whether the selection's focus, the end the keyboard moves, comes before its anchor. */
export function selectionIsBackward(): boolean {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = window.getSelection() ?? {};
  if (!anchorNode || !focusNode) return false;
  const anchor = document.createRange();
  anchor.setStart(anchorNode, anchorOffset!);
  return anchor.comparePoint(focusNode, focusOffset!) < 0;
}

/** Selects the citation's words natively, across the element's text nodes, with the focus at the start when backward. */
export function selectCitation({
  element,
  citation,
  backward,
}: {
  element: HTMLElement;
  citation: PropCitation;
  backward: boolean;
}) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let from: [Node, number] | undefined;
  let to: [Node, number] | undefined;
  let at = 0;
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const length = text.textContent!.length;
    if (citation.start >= at && citation.start < at + length) from = [text, citation.start - at];
    if (citation.end > at && citation.end <= at + length) to = [text, citation.end - at];
    at += length;
  }
  if (!from || !to) return;
  const [anchor, focus] = backward ? [to, from] : [from, to];
  window.getSelection()?.setBaseAndExtent(anchor[0], anchor[1], focus[0], focus[1]);
}

export function excerptForCitation({
  statement,
  citation,
}: {
  statement: string;
  citation: PropCitation | undefined;
}): string {
  if (!citation) return "";
  return statement.substring(citation.start, citation.end);
}
