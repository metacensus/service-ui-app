import {
  AnalysisCaution_Kind,
  AnalysisFinding_Kind,
  AnalysisMeasure_Kind,
  AnalysisNotPoolable_Reason,
  AnalysisTable_Column_Role,
  Analysis_Status,
  type Analysis,
  type AnalysisFinding,
  type AnalysisHeterogeneity,
  type AnalysisNotPoolable,
  type AnalysisPooledEstimate,
  type AnalysisStep,
  type AnalysisTable,
} from "@metacensus/library-api";

/** Each recorded value of the analysis by its reference. */
export type Values = ReadonlyMap<string, string>;

export const valuesOf = (analysis: Analysis): Values => new Map((analysis.receipt?.values ?? []).map((v) => [v.ref, v.value]));

/** A number as the app writes it: to two places, or two significant figures under 0.01. */
export const formatNumber = (n: number) => (n === 0 ? "0" : Math.abs(n) < 0.01 ? n.toPrecision(2) : n.toFixed(2));

/** A recorded value as the app writes it: as `formatNumber`, and a whole number as printed. */
export function formatValue(printed: string): string {
  const n = Number(printed);
  if (printed === "" || !Number.isFinite(n) || !printed.includes(".")) return printed;
  return formatNumber(n);
}

/** The value a reference names, formatted; a dash for one the receipt lacks. */
export const resolve = (values: Values, ref: string) => {
  const printed = values.get(ref);
  return printed === undefined ? "—" : formatValue(printed);
};

/** The narrative's text with each `{ref}` resolved through the receipt. */
export const reading = (text: string, values: Values) => text.replace(/\{([^{}]+)\}/g, (_, ref: string) => resolve(values, ref));

export const MEASURES: Record<AnalysisMeasure_Kind, { name: string; short: string; log: boolean; none: number }> = {
  [AnalysisMeasure_Kind.Unspecified]: { name: "Estimate", short: "Est.", log: false, none: 0 },
  [AnalysisMeasure_Kind.OddsRatio]: { name: "Odds ratio", short: "OR", log: true, none: 1 },
  [AnalysisMeasure_Kind.RiskRatio]: { name: "Risk ratio", short: "RR", log: true, none: 1 },
};

/** What a fit says when another analysis of its spec had already completed, which the server knows and the app cannot say anyone looked at. */
export const AFTER_EARLIER_RESULT = "after an earlier result was available";

/** The caution the app adds when the last fit's plan was set after an earlier result was available. */
export const PLAN_AFTER_EARLIER_RESULT = `This plan was set ${AFTER_EARLIER_RESULT}.`;

export const CAUTIONS: Record<AnalysisCaution_Kind, string> = {
  [AnalysisCaution_Kind.Unspecified]: "A caution the app cannot name.",
  [AnalysisCaution_Kind.FewerThanFiveStudies]: "Fewer than five studies were pooled.",
  [AnalysisCaution_Kind.HeterogeneityUnreliable]: "Too few studies to measure how much they disagree.",
  [AnalysisCaution_Kind.ZeroCellsRepaired]: "A study's group had no events, and the step repaired it.",
};

export const NOT_POOLABLE: Record<AnalysisNotPoolable_Reason, string> = {
  [AnalysisNotPoolable_Reason.Unspecified]: "The studies cannot be pooled.",
  [AnalysisNotPoolable_Reason.FewerThanTwoStudies]: "Fewer than two studies remain.",
  [AnalysisNotPoolable_Reason.MixedAdjustment]: "Adjusted and unadjusted ratios are mixed.",
  [AnalysisNotPoolable_Reason.OverlapUnresolved]: "Both papers of an overlap remain.",
  [AnalysisNotPoolable_Reason.UnmappedVariants]: "A variant spelling is unmapped.",
  [AnalysisNotPoolable_Reason.Declined]: "The agent declined to pool.",
};

/** One pooled estimate with the heterogeneity of its own. */
export type Estimate = {
  pooled: AnalysisPooledEstimate;
  heterogeneity?: AnalysisHeterogeneity;
  /** The server's cautions on its pooled estimate and on its heterogeneity. */
  cautions: AnalysisCaution_Kind[];
};

/** The analysis's findings, sorted by what the result draws from each. */
export type Findings = {
  /** Every pooled estimate in the findings' order, each with its own heterogeneity. */
  estimates: Estimate[];
  /** The first pooled estimate, which is the headline of a result with several. */
  pooled?: AnalysisPooledEstimate;
  /** The first estimate's heterogeneity. */
  heterogeneity?: AnalysisHeterogeneity;
  /** The heterogeneities no estimate's pool is named by, once the plan is read. */
  unmatched: AnalysisHeterogeneity[];
  tables: AnalysisTable[];
  narrative?: string;
  /** Every not-poolable finding, each with its own studies and reasons. */
  notPoolables: AnalysisNotPoolable[];
  /** The server's cautions across every finding, each once. */
  cautions: AnalysisCaution_Kind[];
  /** The cautions of the findings no estimate owns: tables, the narrative, a heterogeneity no estimate claims. */
  otherCautions: AnalysisCaution_Kind[];
};

/** The plan step a heterogeneity step reads, from its `pool` parameter. */
const poolOf = (plan: readonly AnalysisStep[], { step }: AnalysisHeterogeneity) =>
  plan.find((s) => s.step === step)?.params.find((p) => p.name === "pool")?.value;

/** The findings sorted. A heterogeneity belongs to the pool its step's `pool` parameter names, which `plan` holds; until the plan is read none is matched. A lone heterogeneity whose step names no pool, and is not another pool's step, belongs to a lone estimate. */
export function findingsOf(findings: readonly AnalysisFinding[], plan?: readonly AnalysisStep[]): Findings {
  const of = (kind: AnalysisFinding_Kind) => findings.find((f) => f.kind === kind);
  const pools = findings.flatMap((f) => (f.kind === AnalysisFinding_Kind.PooledEstimate && f.pooledEstimate ? [{ pooled: f.pooledEstimate, cautions: f.cautions }] : []));
  const spreads = findings.flatMap((f) => (f.kind === AnalysisFinding_Kind.Heterogeneity && f.heterogeneity ? [{ heterogeneity: f.heterogeneity, cautions: f.cautions }] : []));
  const lone = (() => {
    const [pool, spread] = [pools[0]?.pooled, spreads[0]?.heterogeneity];
    if (!plan || pools.length !== 1 || spreads.length !== 1 || !pool || !spread || poolOf(plan, spread) !== undefined) return undefined;
    const at = plan.find((s) => s.step === spread.step);
    return at?.call === "pool" && at.step !== pool.step ? undefined : spreads[0];
  })();
  const estimates: Estimate[] = pools.map(({ pooled, cautions }) => {
    const spread = plan ? (spreads.find((h) => poolOf(plan, h.heterogeneity) === pooled.step) ?? lone) : undefined;
    return { pooled, heterogeneity: spread?.heterogeneity, cautions: [...new Set([...cautions, ...(spread?.cautions ?? [])])] };
  });
  const matched = new Set(estimates.flatMap((e) => (e.heterogeneity ? [e.heterogeneity] : [])));
  const otherCautions = findings.flatMap((f) =>
    f.kind === AnalysisFinding_Kind.PooledEstimate || (f.kind === AnalysisFinding_Kind.Heterogeneity && f.heterogeneity && matched.has(f.heterogeneity)) ? [] : f.cautions,
  );
  return {
    estimates,
    pooled: estimates[0]?.pooled,
    heterogeneity: estimates[0]?.heterogeneity,
    unmatched: plan ? spreads.flatMap(({ heterogeneity }) => (matched.has(heterogeneity) ? [] : [heterogeneity])) : [],
    tables: findings.flatMap((f) => (f.kind === AnalysisFinding_Kind.Table && f.table ? [f.table] : [])),
    narrative: of(AnalysisFinding_Kind.Narrative)?.narrative?.text,
    notPoolables: findings.flatMap((f) => (f.kind === AnalysisFinding_Kind.NotPoolable && f.notPoolable ? [f.notPoolable] : [])),
    cautions: [...new Set(findings.flatMap((f) => f.cautions))],
    otherCautions: [...new Set(otherCautions)],
  };
}

/** Whether the findings say the studies do not pool and hold no estimate. */
export const notPoolableOnly = ({ estimates, notPoolables }: Findings) => notPoolables.length > 0 && estimates.length === 0;

/** The result's tabs, each from its finding: the chosen estimate's Forest and
 *  Heterogeneity, a heterogeneity no estimate claims under its step, one per
 *  table under its title, and the chosen estimate's Data beside the forest. */
export type ResultTab = { value: string; label: string } & (
  | { kind: "forest" | "data"; pooled: AnalysisPooledEstimate }
  | { kind: "heterogeneity"; heterogeneity: AnalysisHeterogeneity }
  | { kind: "table"; table: AnalysisTable }
);

/** The tabs of the estimate at `step`, the first when none is named. */
export function tabsOf(findings: Findings, step?: string): ResultTab[] {
  if (notPoolableOnly(findings)) return [];
  const { estimates, unmatched, tables } = findings;
  const chosen = estimates.find((e) => e.pooled.step === step) ?? estimates[0];
  return [
    ...(chosen ? [{ value: "forest", label: "Forest", kind: "forest" as const, pooled: chosen.pooled }] : []),
    ...(chosen?.heterogeneity ? [{ value: "heterogeneity", label: "Heterogeneity", kind: "heterogeneity" as const, heterogeneity: chosen.heterogeneity }] : []),
    ...unmatched.map((h) => ({ value: `heterogeneity-${h.step}`, label: `Heterogeneity · ${h.step}`, kind: "heterogeneity" as const, heterogeneity: h })),
    ...tables.map((table, i) => ({ value: `table-${i}`, label: table.title, kind: "table" as const, table })),
    ...(chosen ? [{ value: "data", label: "Data", kind: "data" as const, pooled: chosen.pooled }] : []),
  ];
}

const METHODS: Record<string, string> = { fixed_effect: "Fixed effect", random_effects: "Random effects" };
const ESTIMATORS: Record<string, string> = { reml: "REML", dersimonian_laird: "DerSimonian-Laird" };

/** The pooling step's model in words, from its `method` and, for random effects, its `tau_squared`: "Random effects (REML)". A `pool` that names neither takes the library's defaults, random effects by REML; a step of another call reads as its call. */
export function modelOf(plan: readonly AnalysisStep[] | undefined, step: string | undefined): string | undefined {
  const pooling = plan?.find((s) => s.step === step);
  if (!pooling) return undefined;
  if (pooling.call !== "pool") return pooling.call;
  const param = (name: string) => pooling.params.find((p) => p.name === name)?.value;
  const method = param("method") || "random_effects";
  const estimator = method === "random_effects" ? param("tau_squared") || "reml" : "";
  return `${METHODS[method] ?? method}${estimator ? ` (${ESTIMATORS[estimator] ?? estimator})` : ""}`;
}

/** An estimate named by its model and step: "Fixed effect · step s3"; the step alone while the plan is unread. */
export const estimateName = (plan: readonly AnalysisStep[] | undefined, { step }: AnalysisPooledEstimate) =>
  [modelOf(plan, step), `step ${step}`].filter(Boolean).join(" · ");

/** A not-poolable reason as the library names it, "fewer_than_two_studies", written as the contract does. */
const reasonNamed = (name: string) => {
  const written = name.replace(/(^|_)([a-z])/g, (_, __, c: string) => c.toUpperCase());
  return Object.values(AnalysisNotPoolable_Reason).find((reason) => reason === written);
};

/** The reasons the plan gives for a row left out of the pool at `pool`: each `not_poolable` step before it that marks the row of the effect sizes it reads. Undefined where the plan says none. */
function reasonsFor(plan: readonly AnalysisStep[] | undefined, pool: string, rowId: string): AnalysisNotPoolable_Reason[] | undefined {
  const at = plan?.findIndex((s) => s.step === pool) ?? -1;
  if (!plan || at < 0) return undefined;
  const param = (s: AnalysisStep, name: string) => s.params.find((p) => p.name === name)?.value ?? "";
  const reasons = plan
    .slice(0, at)
    .filter((s) => s.call === "not_poolable" && param(s, "effect_sizes") === param(plan[at]!, "effect_sizes") && [ "", rowId ].includes(param(s, "row")))
    .flatMap((s) => reasonNamed(param(s, "reason")) ?? []);
  return reasons.length > 0 ? reasons : undefined;
}

/** What each estimate left out of the papers a not-poolable finding names, each paper with the reasons the plan gives for that estimate, where it gives them. */
export const leftOutOf = (notPoolable: AnalysisNotPoolable, estimates: readonly Estimate[], plan?: readonly AnalysisStep[]) =>
  estimates.flatMap(({ pooled }) => {
    const kept = new Set(pooled.rows.map((row) => row.paperId));
    const papers = [...new Set(notPoolable.studies.map((study) => study.paperId))]
      .filter((id) => !kept.has(id))
      .map((paperId) => ({ paperId, reasons: reasonsFor(plan, pooled.step, notPoolable.studies.find((s) => s.paperId === paperId)!.rowId) }));
    return papers.length > 0 ? [{ pooled, papers }] : [];
  });

/** The papers a not-poolable finding names that no estimate left out. */
export const keptByAll = (notPoolable: AnalysisNotPoolable, estimates: readonly Estimate[]) =>
  [...new Set(notPoolable.studies.map((study) => study.paperId))].filter((id) => estimates.every(({ pooled }) => pooled.rows.some((row) => row.paperId === id)));

/** The estimates a narrative is about: those whose pool or heterogeneity step its references name. */
export function narrativeAbout(text: string, estimates: readonly Estimate[]): Estimate[] {
  const steps = new Set([...text.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!.split("/")[0]));
  return estimates.filter((e) => steps.has(e.pooled.step) || (e.heterogeneity && steps.has(e.heterogeneity.step)));
}

/** How a result of several estimates reads in the one place that has room for a word: "2 estimates". */
export const estimatesWord = (n: number) => `${n} estimates`;

/** The pooled estimate as its value line: "OR 1.80 (1.30–2.40)". */
export const estimateLine = (pooled: AnalysisPooledEstimate, values: Values) =>
  `${MEASURES[pooled.measure].short} ${resolve(values, pooled.estimate)} (${resolve(values, pooled.ci95Lower)}–${resolve(values, pooled.ci95Upper)})`;

/** How many estimates beyond the headline: "+1 more", nothing for none. */
export const moreLine = (more: number) => (more > 0 ? `+${more} more` : "");

/** What an analysis reads as on its tab, beneath its title, and how many estimates it holds beyond that one. */
export function valueParts(analysis: Analysis): { value: string; more: string } {
  switch (analysis.status) {
    case Analysis_Status.Running:
      return { value: "Running", more: "" };
    case Analysis_Status.Failed:
      return { value: "Failed", more: "" };
    default: {
      const { pooled, estimates, notPoolables } = findingsOf(analysis.findings);
      if (pooled) return { value: estimateLine(pooled, valuesOf(analysis)), more: moreLine(estimates.length - 1) };
      return { value: notPoolables.length > 0 ? "Not poolable" : "Complete", more: "" };
    }
  }
}

/** What an analysis reads as on its tab, with "+1 more" after the first of several estimates. */
export const valueLine = (analysis: Analysis) => Object.values(valueParts(analysis)).filter(Boolean).join(" ");

/** A table's cell as it reads: a label's text, or its value resolved. */
export const cellText = (table: AnalysisTable, row: AnalysisTable["rows"][number], i: number, values: Values) =>
  table.columns[i]?.role === AnalysisTable_Column_Role.Label ? (row.cells[i]?.text ?? "") : resolve(values, row.cells[i]?.value ?? "");
