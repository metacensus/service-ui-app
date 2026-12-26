// The order task kinds are listed in.

import { REVIEW_TASK_KINDS, type ReviewTaskKind } from "../data/reviewIndex";

const KIND_RANK = new Map(REVIEW_TASK_KINDS.map((kind, i) => [kind, i]));

export function compareKinds(a: ReviewTaskKind, b: ReviewTaskKind): number {
  const rank = (k: ReviewTaskKind) => KIND_RANK.get(k) ?? REVIEW_TASK_KINDS.length;
  return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** The kinds `tasks` hold, in section order. */
export const kindsOf = (tasks: Iterable<{ kind: ReviewTaskKind }>): ReviewTaskKind[] =>
  [...new Set([...tasks].map((t) => t.kind))].sort(compareKinds);
