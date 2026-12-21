import {
  AnalysisDrop_Reason,
  AnalysisSandbox_Kind,
  Provenance_Act,
  ResultEvidence_Kind,
  Value_Kind,
  type AnalysisSpec,
  type Provenance,
  type Result,
  type ResultRow,
} from "@metacensus/library-api";
import { RESULT_FIELDS } from "@/features/reviewer-workspace/model/drilldown/fieldMap";
import { FixtureBuilder, RECORDED, RUN, type Fixture } from "../fake/fixtures";
import { namesOf } from "../fake/papers";

export const SPEC = "as-studies";

/** The papers of the fixture, each with the title the papers read gives it. */
export const TITLES = {
  p1: "Nadir toxicity after fluorouracil",
  p2: "Dose-limiting events in a cohort",
  p3: "A second report of one cohort",
  p4: "A trial without an effect",
  p5: "Registry follow-up",
};

/** Each paper's name as the app reads it. */
export const NAMES = namesOf(TITLES);

const act = (producer: Provenance["producer"]): Provenance => ({ producer, act: Provenance_Act.Produced, method: "", note: "", time: RECORDED });
export const MEMBER = act({ userId: "u1", runId: "", role: "", tool: "" });
export const AGENT = act({
  userId: "u1",
  runId: "",
  role: "",
  tool: "",
  model: { provider: "anthropic", name: "claude-sonnet-5-5", effort: "medium" },
});

const number = (value: string) => ({ kind: Value_Kind.Number, text: "", number: value, flag: false, missing: "" });
const cell = (field: string, value: string, evidenceKeys: string[] = []) => ({ field, values: [number(value)], evidenceKeys, derivations: [] });

const row = (key: string, cells: ResultRow["cells"]): ResultRow => ({ entity: "finding", key, parentKey: "", cells });

const result = (paperId: string, rows: ResultRow[]): Result => ({
  id: `${RUN}-${paperId}`,
  recorded: RECORDED,
  topicId: "t1",
  runId: RUN,
  paperId,
  schemaVersion: "s001",
  evidence: [
    {
      key: "q1",
      kind: ResultEvidence_Kind.Quote,
      ref: "",
      at: "Results",
      text: "The odds ratio was 1.8 (95% CI 1.1 to 2.9) among 120 patients.",
    },
  ],
  rows,
});

const FIELDS = [RESULT_FIELDS.measureType, RESULT_FIELDS.estimate, RESULT_FIELDS.ciLower, RESULT_FIELDS.ciUpper, RESULT_FIELDS.total];

const type = () => ({ field: RESULT_FIELDS.measureType, values: [{ kind: Value_Kind.Text, text: "odds_ratio", number: "", flag: false, missing: "" }], evidenceKeys: [], derivations: [] });
const effect = (estimate: string, lower: string, upper: string, n: string, evidence: string[] = []): ResultRow["cells"] => [
  type(),
  cell(RESULT_FIELDS.estimate, estimate, evidence),
  cell(RESULT_FIELDS.ciLower, lower),
  cell(RESULT_FIELDS.ciUpper, upper),
  cell(RESULT_FIELDS.total, n),
];

/** A topic whose spec `as-studies` keeps five papers' rows: p1's two rows with
 *  one standing for it by the agent, p2 chosen by the member, p3 left out by the agent, p4 with no usable effect, and p5 used. The agent also decided a variant and the overlap of p3. */
export const studiesFixture = (): Fixture => {
  const built = new FixtureBuilder()
    .run(RUN, { name: "PLUGS2 run 1", papers: { p1: 2, p2: 1, p3: 1, p4: 1, p5: 1 }, fields: FIELDS })
    .vocabulary(RUN, "finding.outcome", ["toxicity", "response"])
    .spec(SPEC, { question: "Does the variant raise toxicity?", sandbox: AnalysisSandbox_Kind.StatsPython })
    .build();
  const results = [
    result("p1", [row("p1-0", effect("1.8", "1.1", "2.9", "120", ["q1"])), row("p1-1", effect("1.2", "0.7", "2.0", "40"))]),
    result("p2", [row("p2-0", effect("2.1", "1.2", "3.7", "85"))]),
    result("p3", [row("p3-0", effect("1.9", "1.0", "3.5", "118"))]),
    result("p4", [row("p4-0", [cell("outcome", "0")])]),
    result("p5", [row("p5-0", effect("1.5", "1.1", "2.0", "310"))]),
  ];
  const [base] = built.specs as [AnalysisSpec];
  const spec: AnalysisSpec = {
    ...base!,
    selection: { ...base!.selection!, schemaVersion: "s001" },
    comparability: {
      variants: [{ name: "DPYD*2A", raw: ["DPYD*2A", "IVS14+1G>A"], why: "One variant under two spellings.", acts: [AGENT] }],
      overlaps: [{ keptPaperId: "p2", droppedPaperId: "p3", why: "Same patients.", acts: [AGENT] }],
      studies: [
        { paperId: "p1", rowId: "p1-0", why: "The larger of the paper's two rows.", acts: [AGENT], exposedRowId: "", comparatorRowId: "" },
        { paperId: "p2", rowId: "p2-0", why: "", acts: [MEMBER], exposedRowId: "", comparatorRowId: "" },
        { paperId: "p3", rowId: "p3-0", why: "", acts: [MEMBER], exposedRowId: "", comparatorRowId: "" },
        { paperId: "p5", rowId: "p5-0", why: "", acts: [MEMBER], exposedRowId: "", comparatorRowId: "" },
      ],
      exclusions: [{ paperId: "p3", why: "Reports the same patients as the second study.", acts: [AGENT] }],
    },
    preview: {
      inclusion: {
        papers: 5,
        candidates: 6,
        studies: 3,
        dropped: [
          { paperId: "p1", rowId: "p1-1", reason: AnalysisDrop_Reason.NotPicked },
          { paperId: "p3", rowId: "p3-0", reason: AnalysisDrop_Reason.Excluded },
          { paperId: "p4", rowId: "p4-0", reason: AnalysisDrop_Reason.NoEffect },
        ],
      },
      notPoolable: [],
    },
  };
  const runs = built.runs.map((run) => ({
    ...run,
    frames: run.frames.map((frame) => ({
      ...frame,
      entities: frame.entities.map((entity) => ({
        ...entity,
        fields: entity.fields.map((field) => ({ ...field, mode: "stated" })),
      })),
    })),
  }));
  return { ...built, specs: [spec], runs, results };
};

/** The outcome each paper's rows hold in `uncountedFixture`. */
const OUTCOMES: Record<string, string> = { p1: "toxicity", p2: "toxicity", p3: "toxicity", p4: "response", p5: "response" };

/** `studiesFixture` with an `outcome` field of a vocabulary, which the spec's
 *  filter keeps `toxicity` of: 4 of the 6 rows, in the papers p1, p2 and p3.
 *  p4's and p5's rows hold `response`, so the filter drops p5's only row, which
 *  the spec's studies still name. */
export const uncountedFixture = (): Fixture => {
  const base = studiesFixture();
  const outcome = (paperId: string) => ({
    field: "outcome",
    values: [{ kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary: "finding.outcome", id: OUTCOMES[paperId]!, printed: "" }, missing: "" }],
    evidenceKeys: [],
    derivations: [],
  });
  return {
    ...base,
    runs: base.runs.map((run) => ({
      ...run,
      frames: run.frames.map((frame) => ({
        ...frame,
        entities: frame.entities.map((entity) => ({
          ...entity,
          fields: [...entity.fields, { ...entity.fields[0]!, name: "outcome", vocabulary: "finding.outcome" }],
        })),
      })),
    })),
    results: base.results.map((result) => ({
      ...result,
      rows: result.rows.map((row) => ({ ...row, cells: [...row.cells.filter((c) => c.field !== "outcome"), outcome(result.paperId)] })),
    })),
  };
};
