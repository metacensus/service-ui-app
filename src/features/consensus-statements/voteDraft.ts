import type { PropCitation, Vote_Position } from "@metacensus/library-api";
import { positionOf, type Position } from "./positions";

/** What a voter has typed or chosen and not yet cast. */
export type VoteDraft = {
  position: Position | null;
  explanation: string;
  citation: PropCitation | undefined;
};

const keyOf = (propId: string) => `vote-draft:${propId}`;

const storage = () => (typeof window === "undefined" ? null : window.sessionStorage);

/** The draft kept for a prop in this session, or `undefined`. */
export function readVoteDraft(propId: string): VoteDraft | undefined {
  try {
    const parsed: unknown = JSON.parse(storage()?.getItem(keyOf(propId)) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const { position, explanation, citation } = parsed as Partial<VoteDraft>;
    return {
      position: positionOf(position as Vote_Position)?.value ?? null,
      explanation: typeof explanation === "string" ? explanation : "",
      citation:
        citation && typeof citation.start === "number" && typeof citation.end === "number"
          ? { start: citation.start, end: citation.end }
          : undefined,
    };
  } catch {
    return undefined;
  }
}

const same = (a: VoteDraft, b: VoteDraft) =>
  a.position === b.position &&
  a.explanation === b.explanation &&
  a.citation?.start === b.citation?.start &&
  a.citation?.end === b.citation?.end;

/** Keeps `draft` for the prop, or clears it when it is what the form opened with. */
export function keepVoteDraft(propId: string, draft: VoteDraft, opened: VoteDraft) {
  try {
    if (same(draft, opened)) storage()?.removeItem(keyOf(propId));
    else storage()?.setItem(keyOf(propId), JSON.stringify(draft));
  } catch {
    // A full or blocked store only loses the convenience.
  }
}

export function clearVoteDraft(propId: string) {
  try {
    storage()?.removeItem(keyOf(propId));
  } catch {
    // As above.
  }
}
