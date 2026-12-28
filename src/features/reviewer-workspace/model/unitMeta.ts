// The order task kinds are listed in.

import type { ReviewTaskKind } from "../data/reviewIndex";

/** `ReviewItem.kind` is the engine's word, not an enum, so kinds order by their spelling: the same order in every run. */
export const compareKinds = (a: ReviewTaskKind, b: ReviewTaskKind): number => (a < b ? -1 : a > b ? 1 : 0);

/** The kinds `tasks` hold, in section order. */
export const kindsOf = (tasks: Iterable<{ kind: ReviewTaskKind }>): ReviewTaskKind[] =>
  [...new Set([...tasks].map((t) => t.kind))].sort(compareKinds);
