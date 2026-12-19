import { Fragment, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnalysisTable_Column_Role, Analysis_Status, type Analysis, type AnalysisSpec, type AnalysisStudyEstimate } from "@metacensus/library-api";
import { DataTable, Notice, Prose, SegmentedControl, StatusChip, Tabs, type DataTableColumn } from "@metacensus/library-ui";
import { apiClient } from "@/lib/apiClient";
import { papersQuery } from "@/features/papers/data/papers";
import { useUsers } from "@/features/members";
import { retryUnlessRefused } from "@/features/extraction";
import { Section, type SectionProps, type SourceSlot } from "../shell/section";
import { sourceReads } from "../sources/model";
import { useSources } from "../sources/Sourced";
import type { ShelfState } from "../shelf/useShelf";
import { ForestPlot, forestScale, type ForestEstimate, type ForestRow } from "./ForestPlot";
import { Headline } from "./Headline";
import {
  CAUTIONS,
  MEASURES,
  NOT_POOLABLE,
  PLAN_AFTER_EARLIER_RESULT,
  cellText,
  estimateName,
  findingsOf,
  formatNumber,
  keptByAll,
  leftOutOf,
  narrativeAbout,
  modelOf,
  notPoolableOnly,
  reading,
  resolve,
  tabsOf,
  valuesOf,
  type Findings,
  type ResultTab,
  type Values,
} from "./model";

export type ResultViewProps = {
  analysis: Analysis | undefined;
  /** Its place on the shelf, from 1. */
  number: number;
  /** The revision it ran from, once read: its plan names the model, and its exclusions the studies left out. */
  revision: AnalysisSpec | undefined;
  member: string;
  name: (paperId: string) => string;
  /** Whether reading the revision's plan failed, as it has not while it loads. */
  planUnread?: boolean;
  /** Draws each sourced value so it opens its source, when given. */
  source?: SourceSlot;
};

/** `children`, the value `reference` names, drawn through the source slot when there is one. */
const through = (view: ResultViewProps, reference: string, children: ReactNode) =>
  view.source ? view.source({ reference, children }) : children;

/** The value `ref` names, as written, drawn through the source slot; a dash, plain, for one the receipt lacks. */
const shown = (values: Values, ref: string, view: ResultViewProps) =>
  values.has(ref) ? through(view, ref, resolve(values, ref)) : resolve(values, ref);

/** The narrative with each `{ref}` its value, each drawn through the source slot. */
const narrated = (text: string, values: Values, view: ResultViewProps) =>
  view.source
    ? text.split(/\{([^{}]+)\}/g).map((part, i) => (i % 2 ? <Fragment key={i}>{shown(values, part, view)}</Fragment> : part))
    : reading(text, values);

const number = (values: Values, ref: string) => Number(values.get(ref));

const studyRows = (rows: readonly AnalysisStudyEstimate[], values: Values, name: ResultViewProps["name"]): ForestRow[] =>
  rows.map((row) => ({
    key: row.paperId,
    label: name(row.paperId),
    estimate: number(values, row.estimate),
    lower: number(values, row.ci95Lower),
    upper: number(values, row.ci95Upper),
    weight: row.weight ? number(values, row.weight) : undefined,
  }));

type DataRow = { key: string; study: string; refs: Record<"estimate" | "lower" | "upper" | "weight", string> };

const Panel = ({ tab, values, view }: { tab: ResultTab; values: Values; view: ResultViewProps }) => {
  switch (tab.kind) {
    case "forest": {
      const measure = MEASURES[tab.pooled.measure];
      const pooled: ForestEstimate = {
        label: "Pooled",
        estimate: number(values, tab.pooled.estimate),
        lower: number(values, tab.pooled.ci95Lower),
        upper: number(values, tab.pooled.ci95Upper),
      };
      const pooledPapers = new Set(tab.pooled.rows.map((r) => r.paperId));
      const refs = new Map([
        ["pooled", { estimate: tab.pooled.estimate, weight: "" }],
        ...tab.pooled.rows.map((r) => [r.paperId, { estimate: r.estimate, weight: r.weight }] as const),
      ]);
      const rows: ForestRow[] = [
        ...studyRows(tab.pooled.rows, values, view.name),
        ...(view.revision?.comparability?.exclusions ?? [])
          .filter((e) => !pooledPapers.has(e.paperId))
          .map((e): ForestRow => ({ key: e.paperId, label: view.name(e.paperId), leftOut: true })),
      ];
      return (
        <ForestPlot
          label="Forest plot"
          measure={measure.name}
          rows={rows}
          pooled={pooled}
          scale={forestScale(rows, pooled, measure.log ? "log" : "linear", measure.none)}
          format={formatNumber}
          value={(key, column, words) => {
            const reference = refs.get(key)?.[column];
            return reference ? through(view, reference, words) : words;
          }}
        />
      );
    }
    case "heterogeneity":
      return (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
          <dt className="font-medium">I²</dt>
          <dd>{shown(values, tab.heterogeneity.iSquared, view)}%</dd>
          <dt className="font-medium">τ²</dt>
          <dd>{shown(values, tab.heterogeneity.tauSquared, view)}</dd>
          <dt className="font-medium">Cochran's Q, p</dt>
          <dd>{shown(values, tab.heterogeneity.pValue, view)}</dd>
        </dl>
      );
    case "table": {
      const { table } = tab;
      const rows = table.rows.map((row, i) => ({ key: i, cells: table.columns.map((_, c) => cellText(table, row, c, values)) }));
      const columns: DataTableColumn<(typeof rows)[number]>[] = table.columns.map((column, c) => ({
        key: column.key,
        header: column.label,
        value: (row) => row.cells[c] ?? "",
        render: (row) => {
          const ref = column.role === AnalysisTable_Column_Role.Label ? "" : (table.rows[row.key]?.cells[c]?.value ?? "");
          return ref ? shown(values, ref, view) : (row.cells[c] ?? "");
        },
      }));
      return <DataTable label={table.title} rows={rows} columns={columns} rowKey={(row) => row.key} filterLabel="" />;
    }
    case "data": {
      const rows: DataRow[] = tab.pooled.rows.map((row) => ({
        key: row.paperId,
        study: view.name(row.paperId),
        refs: { estimate: row.estimate, lower: row.ci95Lower, upper: row.ci95Upper, weight: row.weight },
      }));
      const column = (key: keyof DataRow["refs"], header: string): DataTableColumn<DataRow> => ({
        key,
        header,
        value: (row) => (row.refs[key] ? resolve(values, row.refs[key]) : "—"),
        render: (row) => (row.refs[key] ? shown(values, row.refs[key], view) : "—"),
      });
      const columns: DataTableColumn<DataRow>[] = [
        { key: "study", header: "Study" },
        column("estimate", MEASURES[tab.pooled.measure].name),
        column("lower", "Lower"),
        column("upper", "Upper"),
        column("weight", "Weight"),
      ];
      return <DataTable label="Pooled studies" rows={rows} columns={columns} rowKey={(row) => row.key} filterLabel="" />;
    }
  }
};

/** The set-aside notice: for each not-poolable finding what each estimate left out, each paper with the reasons the plan gives for that estimate, and the papers it names that no estimate left out. Reasons the plan cannot place come from the finding. */
const SetAside = ({ findings, view }: { findings: Findings; view: ResultViewProps }) => {
  const plan = view.revision?.plan;
  const entries = findings.notPoolables.map((notPoolable) => {
    const omissions = leftOutOf(notPoolable, findings.estimates, plan);
    const placed = omissions.length > 0 && omissions.every(({ papers }) => papers.every(({ reasons }) => reasons));
    return { notPoolable, omissions, placed, kept: keptByAll(notPoolable, findings.estimates) };
  });
  if (entries.every(({ notPoolable, omissions, kept }) => omissions.length === 0 && kept.length === 0 && notPoolable.reasons.length === 0 && !notPoolable.unblock)) return null;
  return (
    <Notice tone="info" title="Set aside">
      {entries.map(({ notPoolable, omissions, placed, kept }, i) => (
        <div key={i}>
          {omissions.map(({ pooled, papers }) => (
            <p key={pooled.step}>
              Left out of {estimateName(plan, pooled)}: {papers.map(({ paperId, reasons }) => `${view.name(paperId)}${reasons ? ` (${reasons.map((reason) => NOT_POOLABLE[reason]).join(" ")})` : ""}`).join(", ")}.
            </p>
          ))}
          {kept.length > 0 && <p>Set aside, though no estimate shown left it out: {kept.map(view.name).join(", ")}.</p>}
          {!placed && notPoolable.reasons.length > 0 && <p>{notPoolable.reasons.map((reason) => NOT_POOLABLE[reason]).join(" ")}</p>}
          {notPoolable.unblock && <p>To pool them: {notPoolable.unblock}</p>}
        </div>
      ))}
    </Notice>
  );
};

const Finished = ({ analysis, view }: { analysis: Analysis; view: ResultViewProps }) => {
  const values = valuesOf(analysis);
  const plan = view.revision?.plan;
  const findings = findingsOf(analysis.findings, plan);
  const { pooled, estimates, notPoolables, narrative, cautions, otherCautions } = findings;
  const [picked, setPicked] = useState<string>();
  const chosen = estimates.find((e) => e.pooled.step === picked) ?? estimates[0];
  const several = estimates.length > 1;
  // With several estimates the model and k are each estimate's own, said beside it.
  const title = [`Result ${view.number}`, !several && modelOf(plan, pooled?.step), !several && pooled && `k = ${pooled.rows.length}`, `rev ${analysis.specRevision}`, view.member].filter(Boolean);
  const tabs = tabsOf(findings, chosen?.pooled.step);
  const about = narrative ? narrativeAbout(narrative, estimates) : [];
  // With several estimates each caution names the estimate its finding is about.
  const warnings = [
    ...(several
      ? [...estimates.flatMap((e) => e.cautions.map((caution) => `${estimateName(plan, e.pooled)}: ${CAUTIONS[caution]}`)), ...otherCautions.map((caution) => CAUTIONS[caution])]
      : cautions.map((caution) => CAUTIONS[caution])),
    ...(analysis.receipt?.fits.at(-1)?.afterResultSeen ? [PLAN_AFTER_EARLIER_RESULT] : []),
  ];
  return (
    <>
      <p className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-semibold">{title.join(" · ")}</span>
        <StatusChip tone="positive">Gates passed</StatusChip>
      </p>
      {notPoolableOnly(findings) ? (
        <div className="flex flex-col gap-2">
          <p className="text-2xl font-semibold">Not poolable</p>
          {notPoolables.map((notPoolable, i) => (
            <div key={i} className="flex flex-col gap-2">
              <ul className="list-disc pl-5 text-sm">
                {notPoolable.reasons.map((reason) => (
                  <li key={reason}>{NOT_POOLABLE[reason]}</li>
                ))}
              </ul>
              {notPoolable.unblock && <p className="text-sm">To pool them: {notPoolable.unblock}</p>}
            </div>
          ))}
        </div>
      ) : (
        estimates.map(({ pooled: estimate }, i) => (
          <div key={estimate.step} className="flex flex-col gap-1">
            {several && <p className="text-sm">{`${estimateName(plan, estimate)} · k = ${estimate.rows.length}`}</p>}
            {through(
              view,
              estimate.estimate,
              <Headline
                size={i === 0 ? 64 : 32}
                countKey={i === 0 ? analysis.id : `${analysis.id}/${estimate.step}`}
                measure={MEASURES[estimate.measure].name}
                estimate={resolve(values, estimate.estimate)}
                lower={resolve(values, estimate.ci95Lower)}
                upper={resolve(values, estimate.ci95Upper)}
              />,
            )}
          </div>
        ))
      )}
      {notPoolables.length > 0 && !notPoolableOnly(findings) && <SetAside findings={findings} view={view} />}
      {narrative && (
        <Prose size="compact">
          {several && about.length > 0 && <p className="font-medium">About {about.map((e) => estimateName(plan, e.pooled)).join(" and ")}</p>}
          <p>{narrated(narrative, values, view)}</p>
        </Prose>
      )}
      {view.planUnread && estimates.length > 0 && (
        <Notice tone="info">The plan could not be read, so the model and the heterogeneity are not shown.</Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="alert" title="Cautions">
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      )}
      {several && chosen && (
        <SegmentedControl
          label="Estimate shown below"
          value={chosen.pooled.step}
          onChange={setPicked}
          options={estimates.map((e) => ({ value: e.pooled.step, label: estimateName(plan, e.pooled) }))}
        />
      )}
      {tabs.length > 0 && (
        <Tabs
          key={`${analysis.id}/${chosen?.pooled.step}`}
          label={`Result ${view.number}'s findings`}
          panels={tabs.map((tab) => ({ value: tab.value, label: tab.label, panel: <Panel tab={tab} values={values} view={view} /> }))}
        />
      )}
    </>
  );
};

/** The result in view, under a rule: its title line and gates, the pooled estimate as its headline, the narrative, the server's cautions, and a tab per finding. */
export function ResultView(view: ResultViewProps) {
  const { analysis } = view;
  return (
    <div className="border-t border-(--mc-hairline) pt-6">
      <Section title="Result">
        {!analysis ? (
          <p className="text-sm">No result yet. Confirm the studies and run them to see one here.</p>
        ) : analysis.status === Analysis_Status.Running ? (
          <p className="text-sm">Result {view.number} is running. It shows here once it ends.</p>
        ) : analysis.status === Analysis_Status.Failed ? (
          <Notice tone="alert">
            Result {view.number} failed: {analysis.error}
          </Notice>
        ) : (
          <Finished key={analysis.id} analysis={analysis} view={view} />
        )}
      </Section>
    </div>
  );
}

/** The analysis in view on the shelf, with the revision it ran from, the member who ran it and the papers' titles. */
/** The result's values open their sources in the run its revision read, not the run of the spec in view. */
const Result = ({ topicId, chat, shelf }: SectionProps & { shelf: ShelfState }) => {
  const analysis = shelf.selected;
  const revision = useQuery({
    queryKey: ["analysis-spec-revision", topicId, analysis?.analysisSpecId, analysis?.specRevision],
    queryFn: () =>
      apiClient.unsigned.getAnalysisSpec({ topicId, analysisSpecId: analysis!.analysisSpecId, revision: analysis!.specRevision }),
    enabled: analysis !== undefined,
    retry: retryUnlessRefused,
  });
  const pooled = analysis !== undefined && findingsOf(analysis.findings).estimates.length > 0;
  const papers = useQuery({ ...papersQuery(topicId), enabled: pooled });
  const users = useUsers();
  const source = useSources(sourceReads(topicId, analysis, revision.data), chat);
  const titles = new Map((papers.data ?? []).map((paper) => [paper.id, paper.publication.title]));
  const member = analysis && (users.data?.find((user) => user.id === analysis.userId)?.name || analysis.userId);
  return (
    <ResultView
      analysis={analysis}
      number={analysis ? shelf.analyses.indexOf(analysis) + 1 : 0}
      revision={revision.data}
      planUnread={revision.isError}
      member={member ?? ""}
      name={(paperId) => titles.get(paperId) ?? paperId}
      source={source}
    />
  );
};

export default Result;
