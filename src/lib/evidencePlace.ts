import { ResultEvidence_Kind, type ResultEvidence } from "@metacensus/library-api";

const KINDS: Record<ResultEvidence_Kind, string> = {
  [ResultEvidence_Kind.Unspecified]: "",
  [ResultEvidence_Kind.Quote]: "",
  [ResultEvidence_Kind.Table]: "Table",
  [ResultEvidence_Kind.Figure]: "Figure",
};

/** Where in its paper a passage is, as the paper numbers it: "Table 2, Results", or a quote's ref and section. Empty where none is given. */
export const placeOf = ({ kind, ref, at }: Pick<ResultEvidence, "kind" | "ref" | "at">): string =>
  [[KINDS[kind], ref].filter(Boolean).join(" "), at].filter(Boolean).join(", ");
