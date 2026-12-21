// Reviewer-facing labels and accents for task kinds.

import { REVIEW_TASK_KINDS, type ReviewTaskKind } from "../data/reviewIndex";

const HEADINGS: Readonly<Record<string, string>> = {
  inferred: "Inferred",
  derived: "Derived",
  verbatim: "Verbatim",
};

type KindAccent = { border: string; text: string; bar: string };

const NEUTRAL_ACCENT: KindAccent = {
  border: "border-l-mc-ink-secondary",
  text: "text-foreground",
  bar: "bg-mc-ink-secondary",
};

const ACCENTS: Readonly<Record<string, KindAccent>> = {
  inferred: { border: "border-l-mc-blue-bold", text: "text-mc-blue-bold", bar: "bg-mc-blue-bold" },
  derived: { border: "border-l-mc-blue-mid", text: "text-mc-blue-bold", bar: "bg-mc-blue-mid" },
  verbatim: NEUTRAL_ACCENT,
};

/** An engine kind the snapshot does not name is headed by its own word. */
export const kindHeading = (kind: ReviewTaskKind): string => HEADINGS[kind] ?? kind;

export const kindAccent = (kind: ReviewTaskKind): KindAccent => ACCENTS[kind] ?? NEUTRAL_ACCENT;

const KIND_RANK = new Map(REVIEW_TASK_KINDS.map((kind, i) => [kind, i]));

export function compareKinds(a: ReviewTaskKind, b: ReviewTaskKind): number {
  const rank = (k: ReviewTaskKind) => KIND_RANK.get(k) ?? REVIEW_TASK_KINDS.length;
  return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** The kinds `tasks` hold, in section order. */
export const kindsOf = (tasks: Iterable<{ kind: ReviewTaskKind }>): ReviewTaskKind[] =>
  [...new Set([...tasks].map((t) => t.kind))].sort(compareKinds);
