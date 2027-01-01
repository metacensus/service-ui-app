import { AnalysisSpec_Part as Part } from "@metacensus/library-api";
import type { AnalysisSpecPart } from "@metacensus/library-ui";

/** Each part of the spec as the canvas names it: a chip's label or a section's. */
export const PART_NAMES: Record<Part, string> = {
  [Part.Unspecified]: "Part",
  [Part.Question]: "Question",
  [Part.Run]: "Data set",
  [Part.Outcome]: "Outcome",
  [Part.Exposure]: "Exposure",
  [Part.Comparator]: "Comparator",
  [Part.Measure]: "Measure",
  [Part.Derived]: "Values",
  [Part.Counts]: "Counts",
  [Part.Tally]: "Tally",
  [Part.Filter]: "Filter",
  [Part.Variant]: "Variant",
  [Part.Study]: "Study",
  [Part.Overlap]: "Overlap",
  [Part.Exclusion]: "Left out",
  [Part.Step]: "Step",
  [Part.Sandbox]: "Sandbox",
};

export const YOUR_DATA_PARTS: ReadonlySet<AnalysisSpecPart> = new Set<AnalysisSpecPart>([
  Part.Outcome,
  Part.Exposure,
  Part.Comparator,
  Part.Measure,
  Part.Derived,
  Part.Counts,
  Part.Filter,
]);
