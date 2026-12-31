import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import type { Fixture } from "../fake/fixtures";
import { yourDataFixture } from "./fixtures";

/** The specs of `staleFixture`, each naming fields the run's frame does not hold. */
export const STALE_SPECS = { clause: "as-stale-clause", filter: "as-stale-filter", counts: "as-stale-counts" } as const;

const keeps = (field: string): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values: ["x"], acts: [] });

const SELECTIONS: Record<string, (selection: AnalysisSelection) => AnalysisSelection> = {
  [STALE_SPECS.clause]: (selection) => ({ ...selection, outcome: keeps("absent_a") }),
  [STALE_SPECS.filter]: (selection) => ({ ...selection, filters: [...selection.filters, keeps("absent_b")] }),
  [STALE_SPECS.counts]: (selection) => ({ ...selection, counts: { events: "absent_c", total: "absent_d" } }),
};

/** The Your data fixture with a spec of as2's revisions per id: `as-stale-clause` names an outcome field the run lacks,
 *  `as-stale-filter` a filter's, and `as-stale-counts` both counts fields. */
export const staleFixture = (): Fixture => {
  const base = yourDataFixture();
  const as2 = base.specs.filter((spec) => spec.id === "as2");
  return {
    ...base,
    specs: [...base.specs, ...Object.entries(SELECTIONS).flatMap(([id, select]) => as2.map((spec) => ({ ...spec, id, selection: spec.selection && select(spec.selection) })))],
  };
};
