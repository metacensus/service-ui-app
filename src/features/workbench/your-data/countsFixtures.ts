import type { RunFrame_Entity } from "@metacensus/library-api";
import type { Fixture } from "../fake/fixtures";
import { SPEC, computedCountsFixture } from "./computedFixtures";

/** The spec whose studies are all arm rows. `SPEC` adds p6, whose two rows are cohort rows. */
export const ARMS_SPEC = "as-counts-arms";

const counts = (names: string[]) => names.map((name) => ({ name, type: "integer", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", missingReasons: [] }));

/** Every count field each entity adds. */
const ADDED: Record<string, string[]> = { arm: ["n_other"], cohort: ["n_events", "n_total", "cases"] };

/** The computed-counts topic with stated counts and p6, where `arm` holds n_events, n_total and n_other, and `cohort`
 *  n_events, n_total and cases, so a change of counts fits one entity's rows and not the other's. Both specs leave out p3. */
export const countsFixture = (): Fixture => {
  const base = computedCountsFixture({ mode: "stated", cohort: true });
  const run = base.runs[0]!;
  const entities = run.frames[0]!.entities.map((entity): RunFrame_Entity => ({ ...entity, fields: [...entity.fields, ...counts(ADDED[entity.name] ?? [])] }));
  const latest = base.specs.filter((spec) => spec.id === SPEC).at(-1)!;
  const arms = { ...latest, id: ARMS_SPEC, comparability: { ...latest.comparability!, studies: latest.comparability!.studies.filter((study) => study.paperId !== "p6") } };
  return { ...base, runs: [{ ...run, frames: [{ ...run.frames[0]!, entities }] }], specs: [...base.specs, arms] };
};
