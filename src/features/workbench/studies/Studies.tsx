import { useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AnalysisNotPoolable_Reason,
  type AnalysisComparability,
  type AnalysisComparability_Exclusion,
  type AnalysisCounts,
  type AnalysisConfirmation,
  type AnalysisInclusion,
  type AnalysisSpec,
  type Result,
  type Run,
  type RunFrame,
} from "@metacensus/library-api";
import {
  Button,
  Choice,
  Chip,
  DataTable,
  Notice,
  StatusChip,
  counted,
  runTerms,
  type DataTableColumn,
  type RunTerms,
} from "@metacensus/library-ui";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { cellEvidenceKeys } from "@/lib/cellEvidence";
import type { Marks } from "../proposals/model";
import { Section, type SectionProps, type SourceSlot } from "../shell/section";
import { specQuery } from "../spec/useSpec";
import { writeFailure } from "../spec/write";
import { CLAUSES, checkCounts, fitOf, uncheckedFits, derivedChange, derivedReason, type DerivedCount } from "../your-data/model";
import { useRunData } from "../your-data/useRunData";
import { CONFIRM_STALE_NOTICE, confirmFailure, confirmRevision } from "./confirm";
import { PaperLink, useTopicPapers } from "@/features/papers";
import { ExpandableTable } from "./ExpandableTable";
import {
  DROP_REASONS,
  MISSING,
  NO_STUDY,
  ONE_ROW,
  agentChoices,
  armFields,
  armHeader,
  armsOf,
  cellOf,
  countText,
  dataRows,
  leaveOut,
  obtained,
  printedCell,
  putBack,
  remaining,
  studyRows,
  touches,
  type Arm,
  type StudyRow,
} from "./model";
import { useStudyData } from "./useStudyData";

/** The count of an uncounted revision: the rows its filters keep. `leftOut` names what a derived count leaves out, when it leaves out every one. */
const keptText = (rows: number | undefined, unread: string | undefined, leftOut?: "rows" | "studies") =>
  rows === undefined
    ? (unread ?? "Counting the rows these filters keep.")
    : rows === 0
      ? leftOut
        ? `Every ${leftOut === "rows" ? "row these filters match" : "study"} is left out by its count.`
        : "No row matches these filters. Change them under Your data to keep some."
      : `${counted(rows, "row", "rows")} ${rows === 1 ? "matches" : "match"} these filters.`;

type Tally = { rows: number; papers: number };

/** What a previewed proposal does to the count of the rows the filters keep: the count it makes, the saved content's,
 *  and the papers that count gains and loses. `now` is undefined until the run's rows are read. */
type PreviewCount = { now: Tally | undefined; was: Tally | undefined; added: string[]; dropped: string[] };

const tallyText = ({ rows, papers }: Tally) => `${counted(rows, "row", "rows")} from ${counted(papers, "paper", "papers")}`;

const UNREAD = "The run's rows could not be read, so the rows are not counted.";
const NO_RUN = "The run or schema version this selection names is not there, so its rows cannot be counted.";

const NOT_POOLABLE: Record<AnalysisNotPoolable_Reason, string> = {
  [AnalysisNotPoolable_Reason.Unspecified]: "not poolable",
  [AnalysisNotPoolable_Reason.FewerThanTwoStudies]: "fewer than two studies",
  [AnalysisNotPoolable_Reason.MixedAdjustment]: "adjusted and unadjusted ratios are mixed",
  [AnalysisNotPoolable_Reason.OverlapUnresolved]: "both papers of an overlap remain",
  [AnalysisNotPoolable_Reason.UnmappedVariants]: "a variant spelling is unmapped",
  [AnalysisNotPoolable_Reason.Declined]: "the agent declined",
};

/** The 8px agent dot: an agent's choice, or a proposal that touches the study. */
const AgentDot = ({ label = "Agent's choice" }: { label?: string }) => (
  <span
    role="img"
    aria-label={label}
    className="mt-1.5 inline-block size-2 shrink-0 rounded-full"
    style={{ background: "var(--wb-agent)" }}
  />
);

/** The two views of the section: the studies, or the table the model runs on. */
type View = "studies" | "data";

const VIEWS = [
  { value: "studies", label: "Studies" },
  { value: "data", label: "Data the model runs on" },
] as const;

export type StudiesViewProps = {
  /** The view shown; the toggle beside the heading sets it. */
  view: View;
  onViewChange: (view: View) => void;
  /** Reads each term of the run's values in the member's words. */
  terms: RunTerms;
  /** The studies the model reads: those of the spec, none left out. */
  studies: AnalysisComparability["studies"];
  /** The frame of the selection's schema version, which says how each field is obtained. */
  frame?: RunFrame;
  /** Takes the member to the Counts control. */
  onGoToCounts: () => void;
  /** The server's count of the studies; undefined while it serves no preview. */
  inclusion: AnalysisInclusion | undefined;
  /** Without `inclusion`, what stands for the count: the rows the filters keep, until read undefined. */
  rowsKept?: number;
  /** Without `inclusion`, why the rows are not counted, once they cannot be. */
  unread?: string;
  /** While a proposal is previewed, its count in place of the count at rest. */
  preview?: PreviewCount;
  /** The selection's count fields the run derived, while it keeps reported values only, which the analysis refuses a study for. */
  derived?: DerivedCount[];
  /** No study the analysis would read is left. */
  every?: boolean;
  /** No study the spec names stands, so the analysis would read the run's rows these filters match. */
  byRows?: boolean;
  /** The fields the selection pools its counts from; the list shows each arm's events of total from them, and shows no number without them. */
  counts?: AnalysisCounts;
  /** Why the selection's counts could not be checked against the studies, where they are at stake. */
  unchecked?: string;
  notPoolable: AnalysisNotPoolable_Reason[];
  confirmation: AnalysisConfirmation | undefined;
  rows: StudyRow[];
  /** Every agent choice inside the list: study rows, overlaps and variants. */
  choices: number;
  topicId: string;
  name: (paperId: string) => string;
  run: Run | undefined;
  results: ReadonlyMap<string, Result>;
  source?: SourceSlot;
  /** At rest, the studies the live proposal touches and those an Apply just wrote. */
  marks?: Marks;
  /** The list is folded to one line of names. */
  folded: boolean;
  onReopen: () => void;
  onLeaveOut: (paperId: string) => void;
  /** Leaves out each of the studies, in one write. */
  onLeaveOutAll: (paperIds: string[]) => void;
  onPutBack: (paperId: string) => void;
  onConfirm: () => void;
  /** A write or a confirmation is in flight, or a proposal is previewed. */
  busy: boolean;
  message?: { tone: "alert" | "info"; text: string };
  /** Beneath the list, where the member goes on once the studies are confirmed. */
  footer?: ReactNode;
  defaultExpanded?: string[];
};

/** A study's candidate rows: the one standing for it, and each not used with its reason. */
const Band = ({ row, view }: { row: StudyRow; view: StudiesViewProps }) => {
  const result = view.results.get(row.paperId);
  if (row.candidates.length === 0) return <p className="text-sm">No row of this paper is in the selection.</p>;
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {row.candidates.map((candidate) => (
        <li key={candidate.rowId} className="flex flex-col gap-1">
          <p className="font-medium">
            {candidate.used
              ? view.inclusion ? "Used" : "In the spec"
              : candidate.reason
                ? `Not used: ${DROP_REASONS[candidate.reason]}`
                : "Not used"}
            <span className="font-normal text-(--mc-ink-secondary)">
              {candidate.arm ? ` · ${candidate.arm} arm` : ""} · row {candidate.rowId}
            </span>
          </p>
          {candidate.row ? (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
              {candidate.row.cells.map((cell) => {
                const how = obtained(view.run, cell.field, result?.schemaVersion);
                const quotes = cellEvidenceKeys(cell).flatMap((key) => result?.evidence.find((e) => e.key === key) ?? []);
                return (
                  <div key={cell.field} className="contents">
                    <dt className="text-(--mc-ink-secondary)">{cell.field.replaceAll("_", " ")}</dt>
                    <dd>
                      {printedCell(cell)}
                      {how && <span className="text-(--mc-ink-secondary)"> · {how}</span>}
                      {quotes.map((quote) => {
                        const text = (
                          <q className="block text-(--mc-ink-secondary)">
                            {quote.text}
                            {quote.ref || quote.at ? ` (${[quote.ref, quote.at].filter(Boolean).join(", ")})` : ""}
                          </q>
                        );
                        return (
                          <span key={quote.key}>
                            {view.source ? view.source({ reference: `${candidate.rowId}/${cell.field}`, children: text }) : text}
                          </span>
                        );
                      })}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="text-(--mc-ink-secondary)">Its cells are not read yet.</p>
          )}
        </li>
      ))}
    </ul>
  );
};

/** The arms a counts study stands for, in column order. */
const ARMS: Arm[] = ["exposure", "comparator"];

/** An arm's events of total, each number drawn through the source slot as the cell of the arm row that `counts` names; a dash where the arm row or a cell is not read. */
const ArmCount = ({ view, row, arm, counts }: { view: StudiesViewProps; row: StudyRow; arm: Arm; counts: AnalysisCounts }) => {
  if (row.single) return <>{ONE_ROW}</>;
  const armRow = armsOf(row)[arm];
  const text = countText(armRow, counts);
  if (!view.source || !armRow || text === MISSING) return <>{text}</>;
  const number = (field: string) => view.source!({ reference: `${armRow.key}/${field}`, children: printedCell(cellOf(armRow, [field])) });
  return (
    <>
      {number(counts.events)} of {number(counts.total)}
    </>
  );
};

/** Each field in which a study holds no value: how many studies, and where the others record it. */
const valuelessFields = (used: StudyRow[]) => {
  const byField = new Map<string, { papers: Set<string>; under: Map<string, Set<string>> }>();
  for (const row of used)
    for (const { field, under } of row.fit?.unsaid ?? []) {
      const entry = byField.get(field) ?? { papers: new Set<string>(), under: new Map<string, Set<string>>() };
      entry.papers.add(row.paperId);
      for (const other of under) entry.under.set(other, (entry.under.get(other) ?? new Set<string>()).add(row.paperId));
      byField.set(field, entry);
    }
  return [...byField].map(([field, entry]) => ({
    field,
    studies: entry.papers.size,
    under: [...entry.under].map(([other, papers]): [string, number] => [other, papers.size]),
  }));
};

/** What a study's fit shows in one chip each, for a screen too narrow to show the column of reasons. */
const FitChips = ({ fit }: { fit: StudyRow["fit"] }) => (
  <span className="flex flex-wrap gap-1 whitespace-nowrap md:hidden">
    {fit?.unchecked && <StatusChip tone="neutral">Not checked</StatusChip>}
    {fit && fit.fails.length > 0 && <StatusChip tone="caution">{"Doesn't fit"}</StatusChip>}
    {fit && fit.unsaid.length > 0 && <StatusChip tone="neutral">No value in this field</StatusChip>}
    {fit && fit.unread.length > 0 && <StatusChip tone="neutral">{"Can't tell"}</StatusChip>}
  </span>
);

/** The count a previewed proposal makes, beside the saved content's and the papers it adds or drops. */
const PreviewLine = ({ now, was, added, dropped, name, unread }: PreviewCount & { name: (paperId: string) => string; unread?: string }) => {
  if (!now) return <span>{keptText(undefined, unread)}</span>;
  const unchanged = was && was.rows === now.rows && was.papers === now.papers && added.length + dropped.length === 0;
  if (unchanged) return <span>{tallyText(now)}, unchanged</span>;
  const names = (ids: string[]) => ids.map(name).join(", ");
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <strong style={{ color: "var(--wb-agent)" }}>{tallyText(now)}</strong>
      {was && <span className="text-(--mc-ink-secondary)">was {tallyText(was)}</span>}
      {added.length > 0 && <span className="text-(--mc-ink-secondary)">Adds {names(added)}</span>}
      {dropped.length > 0 && <span className="text-(--mc-ink-secondary)">Drops {names(dropped)}</span>}
    </span>
  );
};

/** Why the list shows no number, and where to choose the fields that give one. */
const CountsUnset = ({ onGoToCounts }: { onGoToCounts: () => void }) => (
  <p className="text-sm">
    No numbers are shown because{" "}
    <Button variant="text" size="compact" onClick={onGoToCounts}>
      Counts
    </Button>{" "}
    is not set. Choose the fields under Counts.
  </p>
);

const quiet = (text: string) => <span className="text-(--mc-ink-secondary)">{text}</span>;

type DataLine = { paperId: string; single: boolean; table: ReturnType<typeof dataRows>[number] };

/** The table the model runs on: a row per study with each arm's events and total and its two row ids, where a count not read is `missing`. */
const DataView = ({ view }: { view: StudiesViewProps }) => {
  const { counts } = view;
  if (!counts) return <CountsUnset onGoToCounts={view.onGoToCounts} />;
  const table = dataRows(view.studies, view.results, counts, view.terms);
  const lines = table.map((row): DataLine => ({ paperId: row.paperId, single: Boolean(view.studies.find((s) => s.paperId === row.paperId)?.rowId), table: row }));
  const arm = (kind: Arm, side: "exposed" | "comparator", field: "events" | "total"): DataTableColumn<DataLine> => {
    const fields = armFields(view.rows, kind, counts, view.frame);
    const mark = field === "events" ? fields.eventsDerived : fields.totalDerived;
    return {
      key: `${side}-${field}`,
      header: `${CLAUSES.find(([clause]) => clause === kind)![1]}, ${fields[field]}${mark ? " · derived" : ""}`,
      value: (line) => (line.single ? ONE_ROW : (line.table[side][field] ?? MISSING)),
      render: (line) => (line.single ? quiet(ONE_ROW) : (line.table[side][field] ?? quiet(MISSING))),
    };
  };
  const columns: DataTableColumn<DataLine>[] = [
    { key: "study", header: "Study", value: (line) => view.name(line.paperId), render: (line) => <PaperLink topicId={view.topicId} paperId={line.paperId} /> },
    arm("exposure", "exposed", "events"),
    arm("exposure", "exposed", "total"),
    arm("comparator", "comparator", "events"),
    arm("comparator", "comparator", "total"),
    { key: "exposedRow", header: "Exposure row", value: (line) => line.table.exposed.rowId || "—", render: (line) => quiet(line.table.exposed.rowId || "—") },
    { key: "comparatorRow", header: "Comparator row", value: (line) => line.table.comparator.rowId || "—", render: (line) => quiet(line.table.comparator.rowId || "—") },
  ];
  return <DataTable label="Data the model runs on" rows={lines} columns={columns} rowKey={(line) => line.paperId} empty={NO_STUDY} />;
};

/** The list and its confirmation, from what has been read. With no `inclusion`
 *  the count is the rows the filters keep. */
export function StudiesView(view: StudiesViewProps) {
  const { inclusion, rows, name, confirmation, folded, choices } = view;
  const poolable = view.notPoolable.length === 0;
  const used = rows.filter((row) => row.state === "used");
  const left = rows.filter((row) => row.refused);
  const unfit = rows.filter((row) => row.state === "used" && row.fit && row.fit.fails.length > 0);
  const valueless = valuelessFields(used);
  const unclear = used.filter((row) => row.fit && row.fit.fails.length === 0 && (row.fit.unchecked || row.fit.unread.length > 0));

  const columns: DataTableColumn<StudyRow>[] = [
    {
      key: "study",
      header: "Study",
      value: (row) => name(row.paperId),
      render: (row) => (
        <span
          className="flex flex-col gap-0.5"
          data-proposed={row.proposed ? "" : undefined}
          data-applied={touches(view.marks?.applied, row.paperId) ? "" : undefined}
        >
          <span className="flex items-start gap-2 font-medium">
            {row.agent && <AgentDot />}
            <PaperLink topicId={view.topicId} paperId={row.paperId} />
            {!row.proposed && touches(view.marks?.pending, row.paperId) && <AgentDot label="A proposal is pending" />}
          </span>
          <FitChips fit={row.state === "used" ? row.fit : undefined} />
          {row.agent && row.state === "used" && row.why && <span className="text-sm font-normal text-(--mc-ink-secondary)">{row.why}</span>}
          {row.proposed && (
            <Chip family="purple" className="w-fit">
              {row.proposed}
            </Chip>
          )}
          {row.was && <span className="text-xs">was {row.was}</span>}
        </span>
      ),
    },
    ...(view.counts
      ? ARMS.map((arm): DataTableColumn<StudyRow> => ({
          key: arm,
          header: `${CLAUSES.find(([clause]) => clause === arm)![1]}: ${armHeader(armFields(rows, arm, view.counts!, view.frame))}`,
          value: (row) => (row.single ? ONE_ROW : countText(armsOf(row)[arm], view.counts!)),
          render: (row) => <ArmCount view={view} row={row} arm={arm} counts={view.counts!} />,
        }))
      : []),
    {
      key: "state",
      header: "State",
      value: (row) => row.state,
      render: (row) =>
        row.state === "used" ? (
          inclusion ? <StatusChip tone="positive">Used</StatusChip> : <StatusChip tone="neutral">In the spec</StatusChip>
        ) : (
          <span className="flex flex-col gap-0.5">
            <StatusChip tone="neutral">{row.state === "left out" ? "Left out" : "Not used"}</StatusChip>
            {row.reason && <span className="text-sm">{row.reason}</span>}
          </span>
        ),
    },
    {
      key: "fit",
      header: "Fits the question",
      value: (row) => (row.fit?.fails.length ? "Doesn't fit" : row.fit?.unchecked ? "Not checked" : row.fit?.unsaid.length ? "No value in this field" : row.fit?.unread.length ? "Can't tell" : "—"),
      render: (row) => {
        const fit = row.fit;
        if (!fit) return "—";
        const lines = (texts: string[], quiet = false) =>
          texts.map((text) => (
            <span key={text} className={quiet ? "text-sm text-(--mc-ink-secondary)" : "text-sm"}>
              {text}
            </span>
          ));
        if (!fit.unchecked && fit.fails.length + fit.unsaid.length + fit.unread.length === 0) return "—";
        return (
          <span className="flex flex-col gap-0.5">
            {fit.unchecked && <StatusChip tone="neutral">Not checked</StatusChip>}
            {fit.unchecked && <span className="text-sm text-(--mc-ink-secondary)">{fit.unchecked}</span>}
            {fit.fails.length > 0 && <StatusChip tone="caution">{"Doesn't fit"}</StatusChip>}
            {lines(fit.fails)}
            {fit.unsaid.length > 0 && <StatusChip tone="neutral">No value in this field</StatusChip>}
            {lines(fit.unsaid.map(({ text }) => text), true)}
            {fit.unread.length > 0 && <StatusChip tone="neutral">{"Can't tell"}</StatusChip>}
            {lines(fit.unread, true)}
          </span>
        );
      },
    },
  ];

  return (
    <Section title="Studies and data">
      <Choice look="segments" label="Show" options={VIEWS} value={view.view} onChange={view.onViewChange} />
      {view.view === "data" ? (
        <DataView view={view} />
      ) : (
        <>
          {!folded && !view.counts && <CountsUnset onGoToCounts={view.onGoToCounts} />}
          <p className="flex flex-wrap items-center gap-3 text-sm" data-proposed={view.preview ? "" : undefined}>
            {view.preview ? (
              <PreviewLine {...view.preview} name={name} unread={view.unread} />
            ) : inclusion ? (
              <>
                <span>
                  <strong>{counted(inclusion.studies, "study", "studies")}</strong> found, from{" "}
                  {counted(inclusion.candidates, "candidate row", "candidate rows")} in {counted(inclusion.papers, "paper", "papers")}
                </span>
                <StatusChip tone={poolable ? "positive" : "caution"}>
                  {poolable ? "Can be pooled" : `Cannot be pooled: ${view.notPoolable.map((reason) => NOT_POOLABLE[reason]).join("; ")}`}
                </StatusChip>
              </>
            ) : (
              <span>{keptText(view.rowsKept, view.unread, view.every ? (view.byRows ? "rows" : "studies") : undefined)}</span>
            )}
            {confirmation ? (
              <span className="font-medium" style={{ color: "var(--wb-confirmed)" }}>
                confirmed · rev {confirmation.revision}
              </span>
            ) : (
              <Chip family="grey">Not confirmed</Chip>
            )}
          </p>
          {view.message && <Notice tone={view.message.tone === "alert" ? "problem" : "info"}>{view.message.text}</Notice>}
          {view.unchecked && <Notice tone="info">{view.unchecked}</Notice>}
          {view.derived && view.derived.length > 0 && (view.every || (left.length > 0 && !view.byRows)) && (
            <Notice tone="problem">
              {view.every && view.byRows ? (
                <>
                  Every row these filters match is left out: {derivedReason(view.derived)} The analysis would refuse any study picked from these rows. {derivedChange}
                </>
              ) : (
                <>
                  {view.every
                    ? left.length === 1
                      ? "The study is left out"
                      : "Every study is left out"
                    : `${counted(left.length, "study", "studies")} the spec holds ${left.length === 1 ? "is" : "are"} left out`}
                  : {derivedReason(view.derived)} The analysis refuses {left.length === 1 ? "it" : "them"}, so it would fail. {derivedChange}
                </>
              )}
            </Notice>
          )}
          {unfit.length > 0 && (
            <Notice tone="problem">
              <span className="flex flex-col items-start gap-2">
                <span>
                  {counted(unfit.length, "study", "studies")} {unfit.length === 1 ? "doesn't" : "don't"} match this question. Nothing is removed for you. You can leave {unfit.length === 1 ? "it" : "them"} out here, or change the question under Your data.
                </span>
                <Button variant="secondary" size="compact" disabled={view.busy} onClick={() => view.onLeaveOutAll(unfit.map((row) => row.paperId))}>
                  {unfit.length === 1 ? "Leave it out" : `Leave out these ${unfit.length}`}
                </Button>
              </span>
            </Notice>
          )}
          {valueless.length > 0 && (
            <Notice tone="info">
              <span className="flex flex-col gap-1">
                {valueless.map(({ field, studies, under }) => (
                  <span key={field}>
                    {studies} of {used.length} {studies === 1 ? "studies has" : "studies have"} no value in {field}
                    {under.length > 0 ? `: the same printed words are coded under ${under.map(([other, n]) => `${other} for ${n}`).join(" and under ")}` : ""}.
                  </span>
                ))}
                <span>The app cannot tell whether they fit, so they stay in until you leave them out. Open a study to see its rows, leave it out, or change the question under Your data.</span>
              </span>
            </Notice>
          )}
          {folded ? (
            <p className="flex flex-wrap items-center gap-3 text-sm">
              <span>{used.map((row) => name(row.paperId)).join(", ")}</span>
              {rows.some((row) => touches(view.marks?.pending, row.paperId)) && <AgentDot label="A proposal is pending" />}
              <Button variant="text" size="compact" onClick={view.onReopen}>
                Show studies
              </Button>
            </p>
          ) : (
            <>
              <ExpandableTable
                label="Studies"
                rows={rows}
                columns={columns}
                rowKey={(row) => row.paperId}
                rowLabel={(row) => name(row.paperId)}
                detail={(row) => <Band row={row} view={view} />}
                defaultExpanded={view.defaultExpanded}
                empty={inclusion ? "No study is in the selection." : NO_STUDY}
                action={(row) =>
                  row.state === "used" ? (
                    <Button
                      variant="secondary"
                      size="compact"
                      disabled={view.busy}
                      aria-label={`Leave out ${name(row.paperId)}`}
                      onClick={() => view.onLeaveOut(row.paperId)}
                    >
                      Leave out
                    </Button>
                  ) : row.state === "left out" && !row.refused ? (
                    <Button
                      variant="secondary"
                      size="compact"
                      disabled={view.busy}
                      aria-label={`Put back ${name(row.paperId)}`}
                      onClick={() => view.onPutBack(row.paperId)}
                    >
                      Put back
                    </Button>
                  ) : null
                }
              />
              {!confirmation && (
                <div className="flex flex-col items-start gap-2 border-t border-(--mc-hairline) pt-4">
                  <Button disabled={view.busy || (inclusion ? inclusion.studies : (view.rowsKept ?? 0)) === 0} onClick={view.onConfirm}>
                    {inclusion ? `Confirm ${counted(inclusion.studies, "study", "studies")} as inputs` : "Confirm these rows as inputs"}
                  </Button>
                  <p className="text-sm">{`You agree these rows stand for each study. ${counted(choices, "agent choice", "agent choices")} inside.`}</p>
                  {unclear.length > 0 && (
                    <p className="text-sm">
                      {`${unclear.length} of these couldn't be checked against the question.`}
                    </p>
                  )}
                </div>
              )}
        </>
      )}
        </>
      )}
      {view.footer}
    </Section>
  );
}

/** The section's props, and what its foot hands on once the studies are confirmed. */
type StudiesProps = SectionProps & {
  footer?: (confirmation: AnalysisConfirmation | undefined) => ReactNode;
  /** Takes the member to the Counts control. */
  onGoToCounts: () => void;
};

const Saved = ({ latest, view, spec, proposed, marks, source, footer, onGoToCounts }: StudiesProps & { latest: AnalysisSpec }) => {
  const queryClient = useQueryClient();
  const self = useSelf();
  const [reopened, setReopened] = useState(false);
  const [showing, setShowing] = useState<View>("studies");
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<StudiesViewProps["message"]>();

  const inclusion = latest.preview?.inclusion;
  const known = { comparability: latest.comparability, inclusion };
  const ids = studyRows(view.content.comparability, known, new Map(), proposed).map((row) => row.paperId);
  const { name } = useTopicPapers(latest.topicId);
  const data = useStudyData(latest.topicId, view.content.selection?.runId, ids, latest.selection?.schemaVersion);
  // The run's rows are read always: the rows the filters keep are counted from them, and the spec's studies are checked against the selection's counts.
  const selection = view.content.selection;
  const kept = useRunData(latest.topicId, selection);
  const includeDerived = selection?.includeDerived ?? false;
  const comparability = view.content.comparability;
  const counting = useMemo(() => kept.data && checkCounts(kept.data, selection, comparability), [kept.data, selection, comparability]);
  const rowsKept = counting?.rowsKept;
  const terms = useMemo(
    () => runTerms({ vocabularies: kept.vocabularies, engineVersion: data.run?.engine?.version }),
    [kept.vocabularies, data.run?.engine?.version],
  );
  const saved = spec.content;
  const savedData = useRunData(latest.topicId, proposed && saved ? saved.selection : undefined);
  const was = useMemo(
    () => savedData.data && saved && checkCounts(savedData.data, saved.selection, saved.comparability),
    [savedData.data, saved],
  );
  const preview: PreviewCount | undefined = proposed && {
    now: counting && { rows: counting.rowsKept, papers: counting.papersKept.length },
    was: was && { rows: was.rowsKept, papers: was.papersKept.length },
    added: was && counting ? counting.papersKept.filter((id) => !was.papersKept.includes(id)) : [],
    dropped: was && counting ? was.papersKept.filter((id) => !counting.papersKept.includes(id)) : [],
  };
  const atStake = selection?.counts !== undefined && !includeDerived;
  const unchecked = !atStake
    ? undefined
    : kept.error
      ? "The selection's counts could not be checked against these studies: the run's rows could not be read."
      : kept.unreadable
        ? "The selection's counts could not be checked against these studies: the run or schema version it names is not there."
        : undefined;

  const fits = useMemo(
    () =>
      kept.data
        ? fitOf(kept.data, selection, comparability)
        : uncheckedFits(
            comparability,
            kept.error
              ? "The run's rows could not be read."
              : kept.unreadable
                ? "The run or schema version the selection names is not there."
                : "The run's rows are loading.",
          ),
    [kept.data, kept.error, kept.unreadable, selection, comparability],
  );
  const rows = studyRows(view.content.comparability, known, data.results, proposed, counting?.refused, fits);
  const confirmation = latest.confirmation;
  /** Writes the exclusions `next` makes of those the write applies to, which are what the write before it left. */
  const write = (next: (current: AnalysisComparability_Exclusion[]) => AnalysisComparability_Exclusion[]) => {
    setMessage(undefined);
    spec.write((content) => ({ comparability: { exclusions: next(content.comparability?.exclusions ?? []) } })).catch((cause: unknown) => setMessage({ tone: "alert", text: writeFailure(cause) }));
  };

  const leaveOutAll = (paperIds: string[]) => self.data && write((current) => paperIds.reduce((next, id) => leaveOut(next, id, self.data!.id), current));

  const confirm = async () => {
    setConfirming(true);
    setMessage(undefined);
    const key = specQuery(latest.topicId, latest.id).queryKey;
    try {
      const outcome = await confirmRevision(apiClient.unsigned, latest);
      if (outcome.kind === "confirmed") {
        setReopened(false);
        queryClient.setQueryData(key, { ...latest, confirmation: outcome.confirmation });
      } else {
        queryClient.setQueryData(key, outcome.latest);
        setMessage({ tone: "info", text: CONFIRM_STALE_NOTICE });
      }
    } catch (cause) {
      setMessage({ tone: "alert", text: confirmFailure(cause, latest) });
    } finally {
      setConfirming(false);
    }
  };

  const busy = spec.saving || confirming || proposed !== undefined || !self.data;

  return (
    <StudiesView
      view={showing}
      onViewChange={setShowing}
      terms={terms}
      studies={remaining(comparability ?? { variants: [], overlaps: [], studies: [], exclusions: [] })}
      frame={data.run?.frames.find((f) => f.version === latest.selection?.schemaVersion)}
      onGoToCounts={onGoToCounts}
      inclusion={inclusion}
      rowsKept={rowsKept}
      preview={preview}
      derived={counting?.derived}
      every={counting?.every}
      byRows={counting?.byRows}
      counts={selection?.counts}
      unchecked={unchecked}
      unread={kept.error ? UNREAD : kept.unreadable ? NO_RUN : undefined}
      notPoolable={latest.preview?.notPoolable ?? []}
      confirmation={confirmation}
      rows={rows}
      choices={agentChoices(rows, view.content.comparability)}
      topicId={latest.topicId}
      name={name}
      run={data.run}
      results={data.results}
      source={source}
      marks={marks}
      folded={Boolean(confirmation) && !reopened}
      onReopen={() => setReopened(true)}
      onLeaveOut={(paperId) => leaveOutAll([paperId])}
      onLeaveOutAll={leaveOutAll}
      onPutBack={(paperId) => write((current) => putBack(current, paperId))}
      onConfirm={() => void confirm()}
      busy={busy}
      message={message}
      footer={footer?.(confirmation)}
    />
  );
};

/** One list of studies that is also the confirmation: each study with
 *  its arms' counts, expanding to the data drawn from it, and at its foot the member's
 *  confirmation of the revision as the run's inputs. A study a proposal
 *  changes shows the proposed state, and what it was; at rest, `marks` dots
 *  what the live proposal touches and flashes what an Apply wrote. */
const Studies = (props: StudiesProps) => {
  const latest = props.spec.latest;
  return latest ? <Saved {...props} latest={latest} /> : null;
};

export default Studies;
