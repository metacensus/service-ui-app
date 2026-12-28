import {
  AnalysisCaution_Kind,
  AnalysisFilter_Operator,
  AnalysisFinding_Kind,
  AnalysisMeasure_Kind,
  AnalysisNotPoolable_Reason,
  AnalysisSandbox_Kind,
  AnalysisChatMessage_Role,
  AnalysisTable_Column_Role,
  Analysis_Status,
  RunPaper_Outcome,
  VocabularyEntry_Status,
  Value_Kind,
  type Analysis,
  type AnalysisFinding,
  type AnalysisCall,
  type AnalysisCall_Param,
  type AnalysisChatMessage,
  type AnalysisChatMessage_Proposal,
  type AnalysisChatMessage_Proposal_Reason,
  type AnalysisSpec,
  type AnalysisStep,
  type Result,
  type Run,
  type Vocabulary,
} from "@metacensus/library-api";
import { applyPatch, contentOf, type SpecPatch } from "../spec/model";

/** How an analysis ends, or whether it has. `NotPoolable` is a `Complete`
 *  analysis whose only findings say why the studies do not pool; `TwoEstimates`
 *  one that pools twice, by `TWO_ESTIMATES_PLAN`; `SetAside` one that pools the
 *  studies it kept and says why it set another aside; `LeftOutOfOne` one that
 *  pools twice, the second leaving out a study, by `LEFT_OUT_PLAN`; `LeftOutTwice`
 *  one whose two pools leave the same study out for different reasons, by
 *  `LEFT_OUT_TWICE_PLAN`. */
export type AnalysisState = "Running" | "Complete" | "Failed" | "NotPoolable" | "TwoEstimates" | "SetAside" | "LeftOutOfOne" | "LeftOutTwice";

export type SpecOptions = {
  owner?: string;
  question?: string;
  runId?: string;
  /** The latest revision; each earlier one is held too. 1 by default. */
  revision?: number;
  /** Whether a member has confirmed the latest revision. */
  confirmed?: boolean;
  recorded?: string;
  /** The sandbox its revisions name; `Unspecified` by default. */
  sandbox?: AnalysisSandbox_Kind;
};

export type AnalysisOptions = {
  owner?: string;
  sandbox?: AnalysisSandbox_Kind;
  /** The spec revision it ran from; the spec's latest by default. */
  specRevision?: number;
  recorded?: string;
  error?: string;
  /** The studies a `Complete` analysis pools, each a paper and its row; `POOLED_PAPERS`' first rows by default. */
  studies?: readonly { paperId: string; rowId: string }[];
};

export const RECORDED = "2026-01-01T12:00:00Z";
export const TOPIC = "t1";
export const RUN = "run-1";

const filter = (field: string, values: string[]) => ({
  field,
  operator: AnalysisFilter_Operator.In,
  values,
  acts: [],
});

const step = (key: string, call: string, ...params: [string, string][]): AnalysisStep => ({
  step: key,
  call,
  params: params.map(([name, value]) => ({ name, value })),
  why: "",
});

/** A pool of the effect sizes `from`, as the library's `pool` names its parameters. */
const pool = (key: string, from: string, ...params: [string, string][]) => step(key, "pool", ["effect_sizes", from], ...params);

const effectSizes = step("s0", "effect_sizes", ["input", "studies.csv"], ["measure", "odds_ratio"]);

/** The plan a spec holds: one random-effects pool, which a spec that is run holds beside its effect sizes in `TWO_ESTIMATES_PLAN`. */
const PLAN: AnalysisStep[] = [step("s1", "pool", ["method", "random_effects"], ["tau_squared", "reml"])];

/** The plan a `TwoEstimates` analysis ran from: the effect sizes, a random-effects pool and a fixed-effect one over them, each with its heterogeneity. */
export const TWO_ESTIMATES_PLAN: AnalysisStep[] = [
  effectSizes,
  pool("s1", "s0", ["method", "random_effects"], ["tau_squared", "reml"]),
  step("s2", "heterogeneity", ["pool", "s1"]),
  pool("s3", "s0", ["method", "fixed_effect"]),
  step("s4", "heterogeneity", ["pool", "s3"]),
];

/** The study a `LeftOutOfOne` analysis marks not poolable on its second effect sizes, so only the pool over them leaves it out. */
export const LEFT_OUT_PAPER = "paper-3";

/** The plan a `LeftOutOfOne` analysis ran from: the library refuses a `not_poolable` after a pool of the same effect sizes, so `LEFT_OUT_PAPER` is marked on a second `effect_sizes` step, and only the pool over it leaves the paper out. */
export const LEFT_OUT_PLAN: AnalysisStep[] = [
  effectSizes,
  pool("s1", "s0", ["method", "random_effects"], ["tau_squared", "reml"]),
  step("s2", "heterogeneity", ["pool", "s1"]),
  step("s3", "effect_sizes", ["input", "studies.csv"], ["measure", "odds_ratio"]),
  step("s4", "not_poolable", ["effect_sizes", "s3"], ["reason", "declined"], ["row", `${LEFT_OUT_PAPER}-0`]),
  pool("s5", "s3", ["method", "fixed_effect"]),
  step("s6", "heterogeneity", ["pool", "s5"]),
];

/** The plan a `LeftOutTwice` analysis ran from: `LEFT_OUT_PAPER` marked on each of two `effect_sizes` steps, for a different reason on each, before the pool over it. */
export const LEFT_OUT_TWICE_PLAN: AnalysisStep[] = [
  effectSizes,
  step("s1", "not_poolable", ["effect_sizes", "s0"], ["reason", "mixed_adjustment"], ["row", `${LEFT_OUT_PAPER}-0`]),
  pool("s2", "s0", ["method", "random_effects"], ["tau_squared", "reml"]),
  step("s3", "heterogeneity", ["pool", "s2"]),
  step("s4", "effect_sizes", ["input", "studies.csv"], ["measure", "odds_ratio"]),
  step("s5", "not_poolable", ["effect_sizes", "s4"], ["reason", "declined"], ["row", `${LEFT_OUT_PAPER}-0`]),
  pool("s6", "s4", ["method", "fixed_effect"]),
  step("s7", "heterogeneity", ["pool", "s6"]),
];

const specAt = (id: string, revision: number, options: SpecOptions, confirmed: ReadonlySet<number>): AnalysisSpec => ({
  id,
  recorded: options.recorded ?? RECORDED,
  topicId: TOPIC,
  revision,
  userId: options.owner ?? "u1",
  question: options.question ?? `Exploration ${id}`,
  selection: {
    runId: options.runId ?? RUN,
    schemaVersion: "v1",
    outcome: filter("outcome", ["toxicity"]),
    exposure: filter("exposure", ["variant"]),
    comparator: filter("comparator", ["wild type"]),
    measure: AnalysisMeasure_Kind.OddsRatio,
    includeDerived: false,
    tally: "",
    filters: [],
  },
  comparability: { variants: [], studies: [], overlaps: [], exclusions: [] },
  plan: PLAN,
  sandbox: options.sandbox ?? AnalysisSandbox_Kind.Unspecified,
  fromProposal: 0,
  preview: {
    inclusion: { papers: 4, candidates: 9, studies: 4, dropped: [] },
    notPoolable: [],
  },
  changes: [],
  confirmation: confirmed.has(revision)
    ? {
        recorded: options.recorded ?? RECORDED,
        topicId: TOPIC,
        analysisSpecId: id,
        revision,
        userId: options.owner ?? "u1",
      }
    : undefined,
});

/** The papers a `Complete` analysis pools unless its options name others. */
export const POOLED_PAPERS = ["paper-1", "paper-2", "paper-3"];

/** Each study's estimate, interval and weight, in the order the papers are named; a fourth and later study repeats them. */
const STUDY_VALUES = [
  ["1.8", "1.1", "2.9", "0.41"],
  ["2.1", "1.2", "3.7", "0.33"],
  ["1.5", "1.1", "2.0", "0.26"],
] as const;

const value = (ref: string, value: string) => ({ ref, value });

const receipt = (specRevision: number, values: { ref: string; value: string }[]) => ({
  manifest: "sha256:00",
  library: "stats-0.1.0",
  fits: [{ specRevision, time: RECORDED, afterResultSeen: false }],
  values,
});

type Studies = NonNullable<AnalysisOptions["studies"]>;

/** A study's row as the effect sizes step records it: its references are under that step, by paper. */
const rowsOf = (studies: Studies) =>
  studies.map(({ paperId, rowId }, i) => {
    const [estimate, lower, upper, weight] = STUDY_VALUES[i % STUDY_VALUES.length]!;
    return { paperId, rowId, estimate, lower, upper, weight };
  });

type Row = ReturnType<typeof rowsOf>[number];

/** One pool's values and findings over `rows`: its pooled estimate, a row per study that points at the effect sizes step `from`, and the heterogeneity of the step after it. */
const pooling = (
  rows: readonly Row[],
  at: { from: string; pool: string; spread: string; estimate: [string, string, string]; spreadValues: [string, string, string] },
  cautions: AnalysisCaution_Kind[],
) => {
  const { from, pool, spread } = at;
  const values = [
    value(`${pool}/estimate`, at.estimate[0]),
    value(`${pool}/ci95_lower`, at.estimate[1]),
    value(`${pool}/ci95_upper`, at.estimate[2]),
    value(`${spread}/i_squared`, at.spreadValues[0]),
    value(`${spread}/tau_squared`, at.spreadValues[1]),
    value(`${spread}/p_value`, at.spreadValues[2]),
    ...rows.map((row) => value(`${pool}/weight/${row.paperId}`, row.weight)),
  ];
  const findings: AnalysisFinding[] = [
    {
      kind: AnalysisFinding_Kind.PooledEstimate,
      cautions,
      pooledEstimate: {
        step: pool,
        measure: AnalysisMeasure_Kind.OddsRatio,
        estimate: `${pool}/estimate`,
        ci95Lower: `${pool}/ci95_lower`,
        ci95Upper: `${pool}/ci95_upper`,
        rows: rows.map(({ paperId, rowId }) => ({
          paperId,
          rowId,
          estimate: `${from}/estimate/${paperId}`,
          ci95Lower: `${from}/ci95_lower/${paperId}`,
          ci95Upper: `${from}/ci95_upper/${paperId}`,
          weight: `${pool}/weight/${paperId}`,
          from: [],
          exposedRowId: "",
          comparatorRowId: "",
        })),
      },
    },
    {
      kind: AnalysisFinding_Kind.Heterogeneity,
      cautions: [AnalysisCaution_Kind.HeterogeneityUnreliable],
      heterogeneity: { step: spread, iSquared: `${spread}/i_squared`, tauSquared: `${spread}/tau_squared`, pValue: `${spread}/p_value` },
    },
  ];
  return { values, findings };
};

type Again = "same" | "left-out" | "twice";

/** The pools of an analysis: the effect sizes step each reads, the pool and the heterogeneity step after it. */
const LAYOUTS: Record<"one" | Again, readonly [{ from: string; pool: string; spread: string }, { from: string; pool: string; spread: string }?]> = {
  one: [{ from: "s0", pool: "s1", spread: "s1" }],
  same: [
    { from: "s0", pool: "s1", spread: "s2" },
    { from: "s0", pool: "s3", spread: "s4" },
  ],
  "left-out": [
    { from: "s0", pool: "s1", spread: "s2" },
    { from: "s3", pool: "s5", spread: "s6" },
  ],
  twice: [
    { from: "s0", pool: "s2", spread: "s3" },
    { from: "s4", pool: "s6", spread: "s7" },
  ],
};

/** A `Complete` analysis's receipt and findings over `studies`: the pooled
 *  estimate with a row per study, the heterogeneity, a leave-one-out table and
 *  the narrative, each caution as the server's rules would set it; with
 *  `again`, a second pooled estimate and its heterogeneity, over every study
 *  or, `left-out` and `twice`, over all but `LEFT_OUT_PAPER` (`twice` the first too). */
const complete = (studies: Studies, specRevision: number, again?: Again): Pick<Analysis, "receipt" | "findings"> => {
  const cautions = studies.length < 5 ? [AnalysisCaution_Kind.FewerThanFiveStudies] : [];
  const rows = rowsOf(studies);
  const without = (kept: readonly Row[]) => kept.filter((row) => row.paperId !== LEFT_OUT_PAPER);
  const [at1, at2] = LAYOUTS[again ?? "one"];
  const firstRows = again === "twice" ? without(rows) : rows;
  const first = pooling(firstRows, { ...at1, estimate: ["1.8", "1.3", "2.4"], spreadValues: ["12.5", "0.01", "0.32"] }, cautions);
  const second = at2
    ? pooling(again === "same" ? rows : without(rows), { ...at2, estimate: ["1.6", "1.2", "2.1"], spreadValues: ["40", "0.1", "0.05"] }, cautions)
    : undefined;
  const effectSteps = [...new Set([at1.from, at2?.from ?? at1.from])];
  const values = [
    ...effectSteps.flatMap((from) =>
      rows.flatMap((row) => [
        value(`${from}/estimate/${row.paperId}`, row.estimate),
        value(`${from}/ci95_lower/${row.paperId}`, row.lower),
        value(`${from}/ci95_upper/${row.paperId}`, row.upper),
      ]),
    ),
    ...first.values,
    ...(second?.values ?? []),
    ...firstRows.flatMap((row) => [
      value(`${at1.pool}/loo_estimate/${row.rowId}`, "1.7"),
      value(`${at1.pool}/loo_ci95_lower/${row.rowId}`, "1.1"),
      value(`${at1.pool}/loo_ci95_upper/${row.rowId}`, "2.6"),
    ]),
  ];
  return {
    receipt: receipt(specRevision, values),
    findings: [
      ...first.findings,
      ...(second?.findings ?? []),
      {
        kind: AnalysisFinding_Kind.Table,
        cautions: [],
        table: {
          step: at1.pool,
          title: "Leave one out",
          columns: [
            { key: "left_out", label: "Left out", role: AnalysisTable_Column_Role.Label },
            { key: "estimate", label: "Estimate", role: AnalysisTable_Column_Role.Estimate },
            { key: "lower", label: "Lower", role: AnalysisTable_Column_Role.Lower },
            { key: "upper", label: "Upper", role: AnalysisTable_Column_Role.Upper },
          ],
          rows: firstRows.map(({ paperId, rowId }) => ({
            cells: [
              { text: `Without ${paperId}`, value: "" },
              { text: "", value: `${at1.pool}/loo_estimate/${rowId}` },
              { text: "", value: `${at1.pool}/loo_ci95_lower/${rowId}` },
              { text: "", value: `${at1.pool}/loo_ci95_upper/${rowId}` },
            ],
          })),
        },
      },
      {
        kind: AnalysisFinding_Kind.Narrative,
        cautions: [],
        narrative: {
          text: `Carriers had higher odds of toxicity, {${at1.pool}/estimate} times those of non-carriers (95% CI {${at1.pool}/ci95_lower} to {${at1.pool}/ci95_upper}). The studies disagree little (I² {${at1.spread}/i_squared}%).`,
        },
      },
      ...(again === "left-out" ? [leftOut] : again === "twice" ? [leftTwice] : []),
    ],
  };
};

/** The study a `SetAside` analysis leaves out, which the plan marked not poolable. */
export const SET_ASIDE_PAPER = "paper-4";

const study = (paperId: string) => ({ paperId, rowId: `${paperId}-0`, estimate: "", ci95Lower: "", ci95Upper: "", weight: "", from: [], exposedRowId: "", comparatorRowId: "" });

/** The finding of the not-poolable step of `LEFT_OUT_PLAN`. */
const leftOut: AnalysisFinding = {
  kind: AnalysisFinding_Kind.NotPoolable,
  cautions: [],
  notPoolable: { reasons: [AnalysisNotPoolable_Reason.Declined], studies: [study(LEFT_OUT_PAPER)], unblock: "" },
};

/** The finding of the not-poolable steps of `LEFT_OUT_TWICE_PLAN`: one study, two reasons. */
const leftTwice: AnalysisFinding = {
  kind: AnalysisFinding_Kind.NotPoolable,
  cautions: [],
  notPoolable: {
    reasons: [AnalysisNotPoolable_Reason.MixedAdjustment, AnalysisNotPoolable_Reason.Declined],
    studies: [study(LEFT_OUT_PAPER)],
    unblock: "",
  },
};

const setAside: AnalysisFinding = {
  kind: AnalysisFinding_Kind.NotPoolable,
  cautions: [],
  notPoolable: {
    reasons: [AnalysisNotPoolable_Reason.MixedAdjustment],
    studies: [study(SET_ASIDE_PAPER)],
    unblock: "",
  },
};

const notPoolable: AnalysisFinding = {
  kind: AnalysisFinding_Kind.NotPoolable,
  cautions: [],
  notPoolable: {
    reasons: [AnalysisNotPoolable_Reason.FewerThanTwoStudies],
    studies: [],
    unblock: "Include a second study.",
  },
};

/** What an analysis reads as in `state`: its status, error, receipt and findings. */
export const outcome = (state: AnalysisState, options: AnalysisOptions): Pick<Analysis, "status" | "error" | "receipt" | "findings"> => {
  const specRevision = options.specRevision ?? 1;
  switch (state) {
    case "Running":
      return { status: Analysis_Status.Running, error: "", findings: [] };
    case "Failed":
      return { status: Analysis_Status.Failed, error: options.error ?? "The fit did not converge.", findings: [] };
    case "NotPoolable":
      return { status: Analysis_Status.Complete, error: "", receipt: receipt(specRevision, []), findings: [notPoolable] };
    case "Complete":
    case "TwoEstimates":
    case "SetAside":
    case "LeftOutOfOne":
    case "LeftOutTwice": {
      const studies = options.studies ?? POOLED_PAPERS.map((paperId) => ({ paperId, rowId: `${paperId}-0` }));
      const { receipt, findings } = complete(studies, specRevision, state === "TwoEstimates" ? "same" : state === "LeftOutOfOne" ? "left-out" : state === "LeftOutTwice" ? "twice" : undefined);
      return { status: Analysis_Status.Complete, error: "", receipt, findings: state === "SetAside" ? [...findings, setAside] : findings };
    }
  }
};

/** What a fake starts from. */
export type Fixture = {
  /** Every revision of every spec, oldest first. */
  specs: AnalysisSpec[];
  analyses: Analysis[];
  runs: Run[];
  results: Result[];
  vocabularies: Vocabulary[];
  /** The fields a row's effect rests on, which the fake's preview needs a row to hold one of; unset, every row holds one. */
  effects?: string[];
};

export type RunOptions = {
  name?: string;
  /** Each paper the run extracted, with the rows of its result. */
  papers?: Record<string, number>;
  /** The fields of the run's one entity. */
  fields?: string[];
  /** Papers the run read and the engine's gate refused. */
  failed?: string[];
};

const text = (value: string) => ({ kind: Value_Kind.Text, text: value, number: "", flag: false, missing: "" });

const runOf = (id: string, { name = id, papers = {}, fields = [], failed = [] }: RunOptions): { run: Run; results: Result[] } => ({
  run: {
    id,
    recorded: RECORDED,
    topicId: TOPIC,
    userId: "u1",
    name,
    engine: { name: "comparanda-dev", version: "1", sourceSha256: "", modified: false },
    roles: [],
    papers: [
      ...Object.keys(papers).map((paperId) => ({
        paperId,
        publicationFileId: "",
        inputSha256: "sha256:00",
        outcome: RunPaper_Outcome.Extracted,
        reason: "",
        pins: [],
      })),
      ...failed.map((paperId) => ({
        paperId,
        publicationFileId: "",
        inputSha256: "sha256:00",
        outcome: RunPaper_Outcome.Failed,
        reason: "The paper failed the engine's gate.",
        pins: [],
      })),
    ],
    pins: [],
    frames: [
      {
        version: "s001",
        sha256: "sha256:00",
        entities: [
          {
            name: "finding",
            parent: "",
            key: ["id"],
            fields: fields.map((field) => ({
              name: field,
              type: "string",
              description: "",
              mode: "stated",
              required: false,
              vocabulary: "",
              printedField: "",
              missingReasons: [],
            })),
          },
        ],
      },
    ],
  },
  results: Object.entries(papers).map(([paperId, rows]) => ({
    id: `${id}-${paperId}`,
    recorded: RECORDED,
    topicId: TOPIC,
    runId: id,
    paperId,
    schemaVersion: "s001",
    evidence: [],
    rows: Array.from({ length: rows }, (_, i) => ({
      entity: "finding",
      key: `${paperId}-${i}`,
      parentKey: "",
      cells: fields.map((field) => ({ field, values: [text(`${field} ${i}`)], evidenceKeys: [], derivations: [] })),
    })),
  })),
});

/** Builds a fixture. A spec is added at its latest revision with each earlier
 *  one held beneath it, so a stale `expected_revision` can be provoked; an
 *  analysis is added in the state it should read as, and confirms the
 *  revision it names, since the contract starts an analysis from no other. */
export class FixtureBuilder {
  readonly #specs = new Map<string, SpecOptions>();
  readonly #confirmed = new Map<string, Set<number>>();
  readonly #analyses: Analysis[] = [];
  readonly #runs: { run: Run; results: Result[] }[] = [];
  readonly #vocabularies: Vocabulary[] = [];

  spec(id: string, options: SpecOptions = {}): this {
    this.#specs.set(id, options);
    if (options.confirmed) this.#confirm(id, options.revision ?? 1);
    return this;
  }

  analysis(id: string, specId: string, state: AnalysisState, options: AnalysisOptions = {}): this {
    const spec = this.#specs.get(specId);
    if (!spec) throw new Error(`analysis ${id} names an unknown spec ${specId}`);
    const specRevision = options.specRevision ?? spec.revision ?? 1;
    this.#confirm(specId, specRevision);
    this.#analyses.push({
      id,
      recorded: options.recorded ?? RECORDED,
      topicId: TOPIC,
      analysisSpecId: specId,
      specRevision,
      userId: options.owner ?? spec.owner ?? "u1",
      sandbox: options.sandbox ?? AnalysisSandbox_Kind.StatsPython,
      ...outcome(state, { ...options, specRevision }),
    });
    return this;
  }

  run(id: string, options: RunOptions = {}): this {
    this.#runs.push(runOf(id, options));
    return this;
  }

  vocabulary(runId: string, name: string, labels: string[]): this {
    this.#vocabularies.push({
      id: `${runId}-${name}`,
      recorded: RECORDED,
      topicId: TOPIC,
      runId,
      name,
      version: "v001",
      sha256: "sha256:00",
      closed: true,
      authority: "",
      entries: labels.map((label) => ({
        id: label,
        label,
        status: VocabularyEntry_Status.Active,
        scope: "",
        excludes: "",
        aliases: [],
        broader: "",
        components: [],
        attributes: [],
      })),
      retired: [],
    });
    return this;
  }

  build(): Fixture {
    const specs = [...this.#specs].flatMap(([id, options]) =>
      Array.from({ length: options.revision ?? 1 }, (_, i) => specAt(id, i + 1, options, this.#confirmed.get(id) ?? new Set())),
    );
    return {
      specs,
      analyses: [...this.#analyses],
      runs: this.#runs.map(({ run }) => run),
      results: this.#runs.flatMap(({ results }) => results),
      vocabularies: [...this.#vocabularies],
    };
  }

  #confirm(specId: string, revision: number) {
    this.#confirmed.set(specId, (this.#confirmed.get(specId) ?? new Set()).add(revision));
  }
}

/** A topic with two runs, the first of four papers, and each state the Workbench reads: a spec at its first revision
 *  and unconfirmed; one at its third, confirmed, with a `Running`, a
 *  `Complete` and a `Failed` analysis; and one whose analysis is not poolable. */
export const sampleFixture = (): Fixture =>
  new FixtureBuilder()
    .run(RUN, {
      name: "PLUGS2 run 1",
      papers: { "paper-1": 2, "paper-2": 2, "paper-3": 3, "paper-4": 2 },
      fields: ["outcome", "exposure", "comparator"],
      failed: ["paper-5"],
    })
    .vocabulary(RUN, "finding.outcome", ["toxicity", "response"])
    .run("run-2", { name: "PLUGS2 run 2", papers: { "paper-1": 1 }, fields: ["outcome"] })
    .spec("as1", { question: "Does the variant raise toxicity?", owner: "u1", recorded: "2026-02-01T12:00:00Z" })
    .spec("as2", { question: "Risk by dose", owner: "u2", revision: 3, confirmed: true, recorded: "2026-03-01T12:00:00Z" })
    .spec("as3", { question: "One study only", owner: "u1", confirmed: true, recorded: "2026-04-01T12:00:00Z" })
    .analysis("an1", "as2", "Complete", { specRevision: 2, sandbox: AnalysisSandbox_Kind.StatsR, recorded: "2026-03-02T12:00:00Z" })
    .analysis("an2", "as2", "Failed", { recorded: "2026-03-03T12:00:00Z" })
    .analysis("an3", "as2", "Running", { recorded: "2026-03-04T12:00:00Z" })
    .analysis("an4", "as3", "NotPoolable", { recorded: "2026-04-02T12:00:00Z" })
    .build();

export const minute = (n: number) => new Date(Date.parse(RECORDED) + n * 60_000).toISOString();

const message = (seq: number, role: AnalysisChatMessage_Role, text: string, more: Partial<AnalysisChatMessage> = {}): AnalysisChatMessage => ({
  recorded: minute(seq),
  topicId: TOPIC,
  analysisSpecId: "as1",
  seq,
  role,
  userId: role === AnalysisChatMessage_Role.Member ? "u1" : "",
  text,
  inReplyTo: 0,
  ...more,
});

export const memberMessage = (seq: number, text: string) => message(seq, AnalysisChatMessage_Role.Member, text);
export const agentMessage = (seq: number, text: string, more?: Partial<AnalysisChatMessage>) => message(seq, AnalysisChatMessage_Role.Agent, text, more);

/** The agent's proposal of `patch` over `spec`: the whole update it makes, at that revision, with its `reasons`. */
export const proposalOver = (spec: AnalysisSpec, patch: SpecPatch, reasons: AnalysisChatMessage_Proposal_Reason[] = []): AnalysisChatMessage_Proposal => ({
  baseRevision: spec.revision,
  reasons,
  ...applyPatch(contentOf(spec), patch),
});

/** Each spec of the fixture at its latest revision, oldest first, as `ListAnalysisSpecs` returns them. */
export const latestSpecs = ({ specs }: Pick<Fixture, "specs">): AnalysisSpec[] =>
  [...new Set(specs.map((s) => s.id))].map((id) => specs.filter((s) => s.id === id).at(-1)!);

const param = (name: string, more: Partial<AnalysisCall_Param> = {}): AnalysisCall_Param => ({ name, required: true, defaultValue: "", pattern: "", refers: "", choices: [], unsetReads: "", ...more });
const choices = (...pairs: [string, string][]): AnalysisCall_Param["choices"] => pairs.map(([value, reads]) => ({ value, reads }));

/** The stats library's call registry as `ListAnalysisCalls` answers it: each call's sentence beside its parameters, with the words of each value. */
export const CALLS: AnalysisCall[] = [
  {
    call: "effect_sizes",
    reads: "Works out the {measure} of each study in {input}",
    params: [param("input"), param("measure", { choices: choices(["odds_ratio", "odds ratio"], ["risk_ratio", "risk ratio"]) })],
  },
  {
    call: "not_poolable",
    reads: "Sets aside {row} of {effect_sizes}, because its {effect_sizes.measure} can't be computed without {reason}",
    params: [
      param("effect_sizes", { refers: "effect_sizes" }),
      param("reason", {
        choices: choices(
          ["fewer_than_two_studies", "a second study"],
          ["mixed_adjustment", "estimates adjusted the same way as the rest"],
          ["overlap_unresolved", "a choice of which of two overlapping papers to keep"],
          ["unmapped_variants", "each variant mapped to a known one"],
          ["declined", "the agent's agreement to include it"],
        ),
      }),
      param("row", { required: false, unsetReads: "every study" }),
    ],
  },
  {
    call: "pool",
    reads: "Pools the studies of {effect_sizes} into one estimate, {method}",
    params: [
      param("effect_sizes", { refers: "effect_sizes" }),
      param("method", {
        required: false,
        defaultValue: "random_effects",
        choices: choices(
          ["fixed_effect", "treating them as sharing one true effect"],
          ["random_effects", "letting each study have its own true effect, with the variation between studies estimated by {tau_squared}"],
        ),
      }),
      param("tau_squared", { required: false, defaultValue: "reml", choices: choices(["reml", "restricted maximum likelihood"], ["dersimonian_laird", "the DerSimonian-Laird method"]) }),
    ],
  },
  { call: "heterogeneity", reads: "Measures how far the studies spread around the pooled estimate of {pool}", params: [param("pool", { refers: "pool" })] },
  {
    call: "forest_plot",
    reads: "Draws each study's {pool.effect_sizes.measure} and the pooled estimate of {pool}, and saves the plot as {file}",
    params: [param("pool", { refers: "pool" }), param("file")],
  },
];
