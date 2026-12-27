import {
  AnalysisDrop_Reason,
  AnalysisSpec_Change_Kind,
  AnalysisSpec_Part,
  Provenance_Act,
  Value_Kind,
  type AnalysisComparability,
  type AnalysisComparability_Exclusion,
  type AnalysisCounts,
  type AnalysisInclusion,
  type Provenance,
  type Result,
  type ResultCell,
  type ResultRow,
  type Run,
  type RunFrame,
  type Value,
} from "@metacensus/library-api";
import { derived } from "@metacensus/library-api/analysis";
import { modelTable, runFieldNames, type ModelTableStudyRow, type RunTerms } from "@metacensus/library-ui";
import { changeOf, type Proposed } from "../shell/section";
import type { Fit } from "../your-data/model";

type StudyState = "used" | "left out" | "not used";

/** The arm a counts study's row stands for. */
export type Arm = "exposure" | "comparator";

/** One candidate row of a study's paper: the row or arm rows standing for the study, or one not used and why. */
type Candidate = {
  rowId: string;
  used: boolean;
  /** Set on the exposed and comparator rows of a study under counts. */
  arm?: Arm;
  reason?: AnalysisDrop_Reason;
  row?: ResultRow;
};

export type StudyRow = {
  paperId: string;
  state: StudyState;
  /** Why it is left out or not used. */
  reason: string;
  /** The study names one row, not an arm each, so it has no arm counts. */
  single: boolean;
  /** Whether the state or the row standing for it is an agent's act. */
  agent: boolean;
  /** The one line of why, from the study's or the exclusion's own. */
  why: string;
  candidates: Candidate[];
  /** The study is in the spec, and the analysis refuses it: the run derived its count. `reason` says which. */
  refused?: boolean;
  /** What the question's clauses and filters say of the rows it names; undefined where it is left out or its rows are not read. */
  fit?: Fit;
  /** What a previewed proposal does to it, in words. */
  proposed?: string;
  /** What the saved revision held for it, set beside `proposed`. */
  was?: string;
};

export const DROP_REASONS: Record<AnalysisDrop_Reason, string> = {
  [AnalysisDrop_Reason.Unspecified]: "Not used",
  [AnalysisDrop_Reason.UnmappedVariant]: "Its variant spelling is in no variant",
  [AnalysisDrop_Reason.NotPicked]: "Another row stands for its study",
  [AnalysisDrop_Reason.OverlapsIncluded]: "Its paper overlaps an included one",
  [AnalysisDrop_Reason.Excluded]: "Its paper is left out",
  [AnalysisDrop_Reason.NoEffect]: "It holds no effect with its interval or counts",
  [AnalysisDrop_Reason.OtherMeasure]: "Its ratio is not the selection's measure",
  [AnalysisDrop_Reason.Derived]: "Its effect is derived, and the selection keeps reported values only",
  [AnalysisDrop_Reason.Unpaired]: "It is an arm with no other arm under its parent",
};

/** An act by a run or a model, rather than a member alone or the software acting for one. */
export const isAgentAct = ({ producer }: Provenance) => Boolean(producer && (producer.model || producer.runId));

const byAgent = (acts: Provenance[] | undefined) => (acts ?? []).some(isAgentAct);

const proposedState = (proposed: Proposed | undefined, paperId: string): string | undefined => {
  const study = changeOf(proposed, AnalysisSpec_Part.Study, paperId);
  const exclusion = changeOf(proposed, AnalysisSpec_Part.Exclusion, paperId);
  if (exclusion) {
    return exclusion.kind === AnalysisSpec_Change_Kind.Removed
      ? "Proposed: put back"
      : exclusion.kind === AnalysisSpec_Change_Kind.Added
        ? "Proposed: left out"
        : "Proposed: reason changed";
  }
  if (study) {
    return study.kind === AnalysisSpec_Change_Kind.Added
      ? "Proposed: used"
      : study.kind === AnalysisSpec_Change_Kind.Removed
        ? "Proposed: not used"
        : "Proposed: another row stands for it";
  }
  return undefined;
};

const stateIn = (comparability: AnalysisComparability | undefined, paperId: string): StudyState =>
  comparability?.exclusions.some((e) => e.paperId === paperId)
    ? "left out"
    : comparability?.studies.some((s) => s.paperId === paperId)
      ? "used"
      : "not used";

/** What the saved revision held for a study a proposal changes: the row or
 *  reason a change replaces, else its state. */
const wasOf = (proposed: Proposed | undefined, saved: AnalysisComparability | undefined, paperId: string): string => {
  const changed = (part: AnalysisSpec_Part) => changeOf(proposed, part, paperId)?.kind === AnalysisSpec_Change_Kind.Changed;
  const exclusion = saved?.exclusions.find((e) => e.paperId === paperId);
  const study = saved?.studies.find((s) => s.paperId === paperId);
  if (changed(AnalysisSpec_Part.Exclusion) && exclusion) return exclusion.why || "Left out";
  if (changed(AnalysisSpec_Part.Study) && study) return `row ${study.rowId}`;
  return stateIn(saved, paperId);
};

/** One row per study the spec in view names: its studies, exclusions and the
 *  candidates the saved revision drops, with those the saved revision names and
 *  a proposal removes kept so a proposal can mark them. `view` is the spec in
 *  view, `latest` the saved revision whose preview holds the drops. A study of
 *  the view that `refused` names, with the reason, shows as left out though the
 *  spec holds it. `fits` holds what the question says of each study's rows. */
export function studyRows(
  view: AnalysisComparability | undefined,
  latest: { comparability?: AnalysisComparability; inclusion?: AnalysisInclusion } | undefined,
  results: ReadonlyMap<string, Result>,
  proposed?: Proposed,
  refused: ReadonlyMap<string, string> = new Map(),
  fits: ReadonlyMap<string, Fit> = new Map(),
): StudyRow[] {
  const dropped = latest?.inclusion?.dropped ?? [];
  const papers = new Set<string>();
  for (const source of [view, latest?.comparability]) {
    for (const study of source?.studies ?? []) papers.add(study.paperId);
    for (const exclusion of source?.exclusions ?? []) papers.add(exclusion.paperId);
  }
  for (const drop of dropped) papers.add(drop.paperId);

  return [...papers].map((paperId): StudyRow => {
    const study = view?.studies.find((s) => s.paperId === paperId);
    const exclusion = view?.exclusions.find((e) => e.paperId === paperId);
    const rows = results.get(paperId)?.rows ?? [];
    const own = dropped.filter((drop) => drop.paperId === paperId);
    const rowAt = (rowId: string) => rows.find((row) => row.key === rowId);
    const standing: Candidate[] = !study
      ? []
      : study.rowId
        ? [{ rowId: study.rowId, used: !exclusion, row: rowAt(study.rowId) }]
        : [
            ...(study.exposedRowId ? [{ rowId: study.exposedRowId, used: !exclusion, arm: "exposure" as const, row: rowAt(study.exposedRowId) }] : []),
            ...(study.comparatorRowId ? [{ rowId: study.comparatorRowId, used: !exclusion, arm: "comparator" as const, row: rowAt(study.comparatorRowId) }] : []),
          ];
    const candidates: Candidate[] = [
      ...standing,
      ...own
        .filter((drop) => !standing.some((candidate) => candidate.rowId === drop.rowId))
        .map((drop) => ({ rowId: drop.rowId, used: false, reason: drop.reason, row: rowAt(drop.rowId) })),
    ];
    const proposedText = proposedState(proposed, paperId);
    const out = !exclusion && study ? refused.get(paperId) : undefined;
    return {
      paperId,
      state: out ? "left out" : stateIn(view, paperId),
      refused: out === undefined ? undefined : true,
      single: Boolean(study?.rowId),
      reason: exclusion
        ? exclusion.why || "Left out"
        : out
          ? out
          : study
            ? ""
            : DROP_REASONS[own[0]?.reason ?? AnalysisDrop_Reason.Unspecified],
      agent: byAgent(exclusion?.acts) || byAgent(study?.acts),
      why: exclusion ? exclusion.why : (study?.why ?? ""),
      candidates,
      fit: exclusion ? undefined : fits.get(paperId),
      proposed: proposedText,
      was: proposedText && wasOf(proposed, latest?.comparability, paperId),
    };
  });
}

/** What the list and Run say when the spec names no study. */
export const NO_STUDY = "The spec names no study yet. Ask the agent to propose the studies to pool.";

/** The studies the spec names and leaves in: none left out, and none an overlap drops. */
export const remaining = ({ studies, exclusions, overlaps }: AnalysisComparability) => {
  const out = new Set([...exclusions.map((e) => e.paperId), ...overlaps.map((o) => o.droppedPaperId)]);
  return studies.filter((study) => !out.has(study.paperId));
};

/** Whether `changes` touch a study: its row or its exclusion. */
export const touches = (changes: Proposed | undefined, paperId: string) =>
  Boolean(changeOf(changes, AnalysisSpec_Part.Study, paperId) || changeOf(changes, AnalysisSpec_Part.Exclusion, paperId));

/** The agent's choices inside the list: the rows whose standing or exclusion an agent made, and each variant and overlap an agent decided. */
export const agentChoices = (rows: readonly StudyRow[], comparability: AnalysisComparability | undefined) =>
  rows.filter((row) => row.agent).length +
  (comparability?.variants ?? []).filter((variant) => byAgent(variant.acts)).length +
  (comparability?.overlaps ?? []).filter((overlap) => byAgent(overlap.acts)).length;

/** The exclusions with the paper's added, by the member `userId`. */
export function leaveOut(
  exclusions: readonly AnalysisComparability_Exclusion[],
  paperId: string,
  userId: string,
  now: Date = new Date(),
): AnalysisComparability_Exclusion[] {
  if (exclusions.some((e) => e.paperId === paperId)) return [...exclusions];
  return [
    ...exclusions,
    {
      paperId,
      why: "Left out by the member.",
      acts: [{ producer: { userId, runId: "", role: "", tool: "" }, act: Provenance_Act.Produced, method: "", note: "", time: now.toISOString() }],
    },
  ];
}

/** The exclusions without the paper's. */
export const putBack = (exclusions: readonly AnalysisComparability_Exclusion[], paperId: string) =>
  exclusions.filter((e) => e.paperId !== paperId);

/** A cell of the candidate row among `names`, the first present. */
export const cellOf = (row: ResultRow | undefined, names: readonly string[]): ResultCell | undefined =>
  names.map((name) => row?.cells.find((cell) => cell.field === name)).find(Boolean);

/** A value as the paper printed it. */
export function printed(value: Value): string {
  switch (value.kind) {
    case Value_Kind.Text:
      return value.text;
    case Value_Kind.Number:
      return value.number;
    case Value_Kind.Flag:
      return value.flag ? "yes" : "no";
    case Value_Kind.Term:
      return value.term?.printed || value.term?.id || "";
    case Value_Kind.Quantity:
      return value.quantity?.asPrinted || value.quantity?.value || "";
    case Value_Kind.Missing:
      return value.missing ? `not given (${value.missing.replaceAll("_", " ")})` : "not given";
    default:
      return "";
  }
}

export const printedCell = (cell: ResultCell | undefined) =>
  cell ? cell.values.map(printed).filter(Boolean).join(", ") : "";

const fieldIn = (run: Run | undefined, name: string, schemaVersion: string | undefined) =>
  run?.frames
    .find((f) => f.version === schemaVersion)
    ?.entities.flatMap((entity) => entity.fields)
    .find((f) => f.name === name);

/** The frame's entity and field of `name`: the first entity that holds it. */
const holderOf = (frame: RunFrame | undefined, name: string) => {
  const entity = frame?.entities.find((candidate) => candidate.fields.some((f) => f.name === name));
  const field = entity?.fields.find((f) => f.name === name);
  return entity && field ? { entity: entity.name, field } : undefined;
};

/** How a field's values come to be, in words, from the frame of the result's schema version; empty where the frame or its mode is not known. */
export function obtained(run: Run | undefined, field: string, schemaVersion: string | undefined): string {
  const found = fieldIn(run, field, schemaVersion);
  if (!found) return "";
  if (found.computed || found.mode === "computed") return "Derived by a rule";
  if (found.mode === "read") return "Read from the paper's words";
  if (found.mode === "stated") return "Printed in the paper";
  if (found.mode === "free") return "Chosen by the extractor";
  return "";
}

/** A study's arm rows under counts, each the row read, or undefined where it is not read or the study names none. */
export const armsOf = (row: StudyRow): Record<Arm, ResultRow | undefined> => ({
  exposure: row.candidates.find((c) => c.arm === "exposure")?.row,
  comparator: row.candidates.find((c) => c.arm === "comparator")?.row,
});

/** What an arm cell says where the study names one row. */
export const ONE_ROW = "One row, no arm counts";

/** What a count reads where its arm row or cell is not read. */
export const MISSING = "missing";

/** "12 of 80": an arm row's events of total, from the cells `counts` names; `missing` with no arm row, and where either cell is not read. */
export function countText(row: ResultRow | undefined, counts: AnalysisCounts): string {
  if (!row) return MISSING;
  const events = printedCell(cellOf(row, [counts.events]));
  const total = printedCell(cellOf(row, [counts.total]));
  return events && total ? `${events} of ${total}` : MISSING;
}

/** The two fields an arm column reads, in the member's words, each marked where the frame calls it derived. */
export type ArmFields = { events: string; total: string; eventsDerived: boolean; totalDerived: boolean };

/** `counts`' fields as an arm column names them: the entity of the arm's first row read, else the frame's first entity that holds the field. */
export function armFields(rows: readonly StudyRow[], arm: Arm, counts: AnalysisCounts, frame: RunFrame | undefined): ArmFields {
  const entity = rows.map((row) => armsOf(row)[arm]?.entity).find(Boolean);
  const named = (field: string) => {
    const holder = entity ?? holderOf(frame, field)?.entity;
    return { words: runFieldNames(holder ?? "", [field])[0] ?? field, derived: Boolean(frame && holder) && derived(frame!, holder!, field) };
  };
  const events = named(counts.events);
  const total = named(counts.total);
  return { events: events.words, total: total.words, eventsDerived: events.derived, totalDerived: total.derived };
}

/** An arm column's header: "events of total", with `· derived` after a derived field's words. */
export const armHeader = (fields: ArmFields) =>
  `${fields.events}${fields.eventsDerived ? " · derived" : ""} of ${fields.total}${fields.totalDerived ? " · derived" : ""}`;

/** The table the model runs on: a row per study, in the studies' order, from the rows the page holds. */
export function dataRows(
  studies: readonly AnalysisComparability["studies"][number][],
  results: ReadonlyMap<string, Result>,
  counts: AnalysisCounts,
  terms: RunTerms,
): ModelTableStudyRow[] {
  const rows = new Map([...results.values()].flatMap((result) => result.rows).map((row) => [row.key, { id: row.key, cells: row.cells }] as const));
  return modelTable({ studies, rows, counts, terms });
}
