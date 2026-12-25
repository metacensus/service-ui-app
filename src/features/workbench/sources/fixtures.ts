import { AnalysisFinding_Kind, AnalysisSandbox_Kind, ResultEvidence_Kind, type Analysis, type AnalysisSpec } from "@metacensus/library-api";
import { RECORDED, TOPIC, outcome, type Fixture } from "../fake/fixtures";
import { fileOf, type FakePaper } from "../fake/papers";
import { studiesOf } from "../fake/preview";
import { EFFECT, SPEC, TITLES, studiesFixture } from "../studies/fixtures";

export const ANALYSIS = "an-sourced";

/** Where the first study prints its estimate, and the words it prints there. */
export const TABLE = { ref: "2", at: "Row 1, odds ratio" };
export const PASSAGE = "The odds ratio was 1.8 (95% CI 1.1 to 2.9) among 120 patients.";

/** The papers of the studies' fixture, the first printing its passage in its PDF. */
export const PAPERS: FakePaper[] = Object.entries(TITLES).map(([id, title]) => ({
  id,
  title,
  lines: id === "p1" ? ["Results", `Table ${TABLE.ref}`, PASSAGE] : [],
}));

/** The studies' fixture, confirmed and run: each paper's file recorded on the
 *  run, the first study's estimate resting on its Table 2, and a `Complete`
 *  analysis whose every study estimate names the cell it was rebuilt from. */
export const sourcedFixture = (): Fixture => {
  const base = studiesFixture();
  const spec = base.specs.at(-1)!;
  const confirmed: AnalysisSpec = {
    ...spec,
    confirmation: { recorded: RECORDED, topicId: TOPIC, analysisSpecId: SPEC, revision: spec.revision, userId: "u1" },
  };
  const { findings, ...rest } = outcome("Complete", { studies: studiesOf(spec, base.results, base.effects), specRevision: spec.revision });
  const analysis: Analysis = {
    id: ANALYSIS,
    recorded: RECORDED,
    topicId: TOPIC,
    analysisSpecId: SPEC,
    specRevision: spec.revision,
    userId: "u1",
    sandbox: AnalysisSandbox_Kind.StatsPython,
    ...rest,
    findings: findings.map((finding) =>
      finding.kind === AnalysisFinding_Kind.PooledEstimate && finding.pooledEstimate
        ? {
            ...finding,
            pooledEstimate: {
              ...finding.pooledEstimate,
              rows: finding.pooledEstimate.rows.map((row) => ({ ...row, from: [{ rowId: row.rowId, field: EFFECT }] })),
            },
          }
        : finding,
    ),
  };
  return {
    ...base,
    specs: [confirmed],
    analyses: [analysis],
    runs: base.runs.map((run) => ({ ...run, papers: run.papers.map((paper) => ({ ...paper, publicationFileId: fileOf(paper.paperId) })) })),
    results: base.results.map((result) => ({
      ...result,
      evidence: result.evidence.map((evidence) => ({ ...evidence, kind: ResultEvidence_Kind.Table, ...TABLE, text: PASSAGE })),
    })),
  };
};
