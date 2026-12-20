// Data → Table selection: scope, group, category and item pickers over papers as rows; each row opens its study tree.

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, Info } from "lucide-react";
import { PaperLink } from "@/features/papers";
import { Button, Chip, Combobox, Meter, SearchInput, SegmentedControl, Select, Tooltip } from "@metacensus/library-ui";
import { cleanReason, saveFailedMessage, UNSEALED_MESSAGE } from "@/features/extraction";
import { fmt } from "@/features/reviewer-workspace/model/display";
import { formatOf } from "@/features/reviewer-workspace/model/counts";
import { ApprovedSummary } from "@/features/reviewer-workspace/components/approved/ApprovedSummary";
import { RemovedPaper } from "@/features/reviewer-workspace/components/approved/RemovedPaper";
import { RemovalDialog, type RemovalOutcome } from "@/features/reviewer-workspace/components/RemovalDialog";
import { withMark } from "@/lib/punctuation";
import type { ApprovedRunControls } from "@/features/reviewer-workspace/hooks/useApprovedRun";
import {
  canSelectAll,
  canUnselectAll,
  removable,
  removeLabel,
  selectable,
  selectionSubject,
  viewFilter,
  type TableView,
} from "@/features/reviewer-workspace/model/approvedRunControls";
import { usePaperNameMap } from "@/features/reviewer-workspace/hooks/usePaperNameMap";
import { QUIET_LEGEND } from "./drilldown/parts";
import {
  PAPER,
  categoriesFor,
  categoryCountOf,
  termCount,
  type CategoryCount,
  type Catalog,
  type Combine,
  type PaperIndex,
  type SchemaIndex,
  type SelectionState,
  type SortMode,
  type Term,
  type TermColor,
} from "@/features/reviewer-workspace/model/schemaSelect";

export type SelectState = {
  scope: "all" | "one";
  scopePaper: string;
  /** An entity name or `Paper`; empty until chosen, and when unknown the first group shows. */
  group: string;
  selection: SelectionState;
  combine: Combine;
  sort: SortMode;
  /** Papers whose study tree is open inline. */
  expanded: string[];
  /** Open trees show only findings in the selection, or the whole paper. */
  onlySelection: boolean;
};

export const INITIAL_SELECT_STATE: SelectState = {
  scope: "all",
  scopePaper: "",
  group: "",
  selection: {},
  combine: "any",
  sort: "az",
  expanded: [],
  onlySelection: true,
};

const TEXT_BUTTON_CLASS =
  "text-sm font-medium text-muted-foreground underline-offset-2 enabled:hover:text-foreground enabled:hover:underline disabled:cursor-default disabled:text-mc-ink-secondary";

/* --------------------------------------------------------------- helpers */

/** A light "i" beside a control; hover or keyboard focus shows one sentence on what it does. */
function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip label={text}>
      <button
        type="button"
        className="grid h-6 w-6 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-4 w-4" aria-hidden />
      </button>
    </Tooltip>
  );
}

const INFO = {
  view: "Show every paper, or only the papers in the approved version.",
  combine: "With two or more terms picked, Any shows papers matching at least one; All shows only papers matching every term.",
  findings: "When you expand a paper, show only the findings that match your selected terms, or all of that paper's findings.",
};

function StepLabel({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
      <span className="grid h-5 w-5 place-items-center rounded-full bg-secondary text-[11px] text-foreground">{n}</span>
      {children}
    </div>
  );
}

/**
 * A selectable pill. Colored when it is itself a term (bubble color); dark outline when chosen but split into items.
 * Its count takes one of four shapes: held (the papers), not counted (a placeholder, pulsing while results arrive),
 * none (muted), elsewhere (muted, the papers outside scope ringed).
 */
function TermToggle({
  label,
  id,
  count: { papers, elsewhere },
  arriving,
  chosen,
  color,
  onClick,
}: {
  label: string;
  /** The entry's stored id. */
  id: string;
  count: CategoryCount;
  arriving: boolean;
  chosen: boolean;
  color?: TermColor;
  onClick: () => void;
}) {
  const muted = papers === 0;
  const others = `${elsewhere} ${elsewhere === 1 ? "other" : "others"}`;
  const [title, said] =
    papers === undefined
      ? ["Not counted yet", "not counted"]
      : papers > 0
        ? [`${papers} ${papers === 1 ? "paper" : "papers"} · stored as ${id}`, undefined]
        : elsewhere > 0
          ? // The ringed number follows the label in the name as on screen, which axe requires of a visible word.
            [`None in this paper · ${others}`, `${others}, none in this paper`]
          : ["None", "none"];
  const style = chosen && color ? { backgroundColor: color.soft, borderColor: color.dot, color: color.text } : undefined;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={said && `${label}, ${said}`}
      title={title}
      onClick={onClick}
      style={style}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
        muted ? "border-dashed border-muted-foreground/60" : ""
      } ${
        chosen
          ? color
            ? ""
            : "border-foreground bg-white text-foreground"
          : `bg-white hover:border-mc-ink-secondary hover:bg-secondary/50 ${muted ? "text-muted-foreground" : "text-foreground"}`
      }`}
    >
      {chosen && color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color.dot }} />}
      {chosen && !color && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 truncate">{label}</span>
      {papers === undefined && (
        <span aria-hidden className={`h-2 w-4 shrink-0 rounded-sm bg-muted-foreground/30 ${arriving ? "motion-safe:animate-pulse" : ""}`} />
      )}
      {!!papers && <span className="shrink-0 text-xs tabular-nums opacity-60">{papers}</span>}
      {muted && elsewhere > 0 && (
        <>
          {/* Words the label and the ring apart for axe's visible-text check; the flex row drops it on screen. */}{" "}
          <span aria-hidden className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full border border-current px-1 text-xs tabular-nums">
            {elsewhere}
          </span>
        </>
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ page */

export default function SchemaSelect({
  index,
  readFailed,
  catalog,
  state,
  setState,
  terms,
  colorOf,
  renderPaper,
  approved,
  nameOf: memberName,
  topicId,
}: {
  index: SchemaIndex;
  /** A paper's result could not be read, so its categories stay not counted. */
  readFailed: boolean;
  catalog: Catalog;
  state: SelectState;
  setState: (update: (state: SelectState) => SelectState) => void;
  terms: Term[];
  colorOf: (term: Term) => TermColor;
  renderPaper: (paperId: string) => ReactNode;
  approved: ApprovedRunControls;
  /** A member's name, by user id. */
  nameOf: (userId: string) => string;
  topicId: string;
}) {
  const allPapers = index.papers;
  const names = usePaperNameMap(
    topicId,
    allPapers.map((paper) => paper.paper_id)
  );
  const titleFor = (paperId: string) => names.get(paperId) ?? paperId;
  const rowId = useId();
  // Ticks only select; the approved version changes through the dialog. A tick hidden by the filter is kept but ignored.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [editorOpen, setEditorOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  // Filters rows only; the selection, combine and findings controls keep their meaning.
  const [view, setView] = useState<TableView>("all");
  // A run without a seal takes no change: its controls stay out of view.
  const editable = approved.status === "ready" && !approved.unfinished;
  const effectiveView: TableView = approved.status === "ready" ? view : "all";
  const scoped = state.scope === "one" ? allPapers.filter((paper) => paper.paper_id === state.scopePaper) : allPapers;
  const group =
    state.group === PAPER || catalog.some((entry) => entry.name === state.group)
      ? state.group
      : (catalog[0]?.name ?? PAPER);
  const categories = categoriesFor(catalog, group);
  const chosen = state.selection[group] ?? [];
  const termByKey = new Map(terms.map((term) => [term.key, term]));

  const counted = allPapers.filter((paper) => paper.categories).length;

  const toggled = (list: string[], id: string) => (list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id]);
  const update = (fn: (selection: SelectionState) => SelectionState) =>
    setState((current) => ({ ...current, selection: fn(current.selection) }));
  const toggleIn = (group: string, id: string) =>
    update((selection) => ({ ...selection, [group]: toggled(selection[group] ?? [], id) }));
  const colorOfKey = (key: string) => {
    const term = termByKey.get(key);
    return term && colorOf(term);
  };

  const removeTerm = (term: Term) => toggleIn(term.group, term.category.key);

  /* results */
  const results = useMemo(() => {
    const scored = scoped
      .map((paper) => {
        const hits = terms.map((term) => ({ term, count: termCount(paper, term) })).filter((hit) => hit.count > 0);
        return { paper, hits, findings: hits.reduce((sum, hit) => sum + hit.count, 0) };
      })
      .filter((entry) =>
        terms.length === 0 ? true : state.combine === "all" ? entry.hits.length === terms.length : entry.hits.length > 0
      );
    const name = (entry: (typeof scored)[number]) => titleFor(entry.paper.paper_id);
    const sorters: Record<SortMode, (a: (typeof scored)[number], b: (typeof scored)[number]) => number> = {
      matches: (a, b) => b.hits.length - a.hits.length || b.findings - a.findings || name(a).localeCompare(name(b)),
      findings: (a, b) => b.findings - a.findings || b.paper.row_count - a.paper.row_count,
      az: (a, b) => name(a).localeCompare(name(b)),
    };
    const shown = viewFilter(scored, (entry) => entry.paper.paper_id, effectiveView, approved.removed);
    return shown.sort(sorters[state.sort]); // stable: index order breaks ties
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `titleFor` reads `names`.
  }, [effectiveView, scoped, state.combine, state.sort, terms, approved.removed, names]);

  const isOpen = new Set(state.expanded);
  const toggleOpen = (id: string) =>
    setState((current) => ({
      ...current,
      expanded: toggled(current.expanded, id),
    }));
  const resultIds = results.map((entry) => entry.paper.paper_id);
  const selectableIds = selectable(resultIds, approved.removed);
  const selectedIds = removable(resultIds, ticked, approved.removed);
  // aria-disabled, not disabled: focus returns here after a save that clears every tick.
  const actionDisabled = selectedIds.length === 0;
  const inCount = allPapers.length - allPapers.filter((paper) => approved.removed.has(paper.paper_id)).length;

  const setTicks = (ids: string[], on: boolean) =>
    setTicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  async function removeTicked(reason: string): Promise<RemovalOutcome> {
    const ids = selectedIds;
    const outcome = await approved.remove(ids, cleanReason(reason));
    if (!outcome.ok) return { ok: false, message: saveFailedMessage(outcome, memberName) };
    setTicks(ids, false);
    setEditorOpen(false);
    const left = allPapers.filter((paper) => !outcome.run.removed.some((removal) => removal.paperId === paper.paper_id)).length;
    setSaved(`Removed ${withMark(selectionSubject(ids.map((id) => titleFor(id))), ".")} ${formatOf(left, allPapers.length).text} papers are approved.`);
    return { ok: true };
  }

  async function putBack(paperId: string) {
    const outcome = await approved.putBack([paperId]);
    if (!outcome.ok) return { ok: false as const, message: saveFailedMessage(outcome, memberName, "putBack") };
    setSaved(`Put back ${withMark(titleFor(paperId), ".")}`);
    return { ok: true as const };
  }

  return (
    <div className="pb-16">
      {/* scope */}
      <div className="flex flex-col gap-2 pt-5 md:flex-row md:items-center">
        <SegmentedControl
          className={QUIET_LEGEND}
          label="Scope"
          value={state.scope}
          options={[
            { value: "all", label: "All papers" },
            { value: "one", label: "One paper" },
          ]}
          onChange={(scope) =>
            setState((current) => ({ ...current, scope, scopePaper: current.scopePaper || allPapers[0]?.paper_id || "" }))
          }
        />
        {state.scope === "one" && (
          <Select
            aria-label="Paper"
            className="min-w-0 md:max-w-md md:flex-1"
            value={state.scopePaper}
            onChange={(event) => setState((current) => ({ ...current, scopePaper: event.target.value }))}
          >
            {allPapers.map((paper) => (
              <option key={paper.paper_id} value={paper.paper_id}>
                {titleFor(paper.paper_id)}
              </option>
            ))}
          </Select>
        )}
      </div>

      <div className="mt-4 rounded-lg border bg-white p-4 shadow-sm md:p-5">
        {/* 1. group */}
        <StepLabel n={1}>Group</StepLabel>
        <SegmentedControl
          className={QUIET_LEGEND}
          label="Schema group"
          value={group}
          options={[...catalog, { name: PAPER, title: PAPER }].map(({ name, title }) => {
            const count = terms.filter((term) => term.group === name).length;
            return { value: name, label: count > 0 ? `${title} · ${count}` : title };
          })}
          onChange={(value) => setState((current) => ({ ...current, group: value }))}
        />

        {/* 2. categories */}
        {group !== PAPER ? (
          <div className="mt-5">
            <StepLabel n={2}>
              Category
              {counted < allPapers.length && (
                <Meter
                  aria-label="Papers counted"
                  className="ml-2 w-40 grid-cols-[auto_1fr] items-center gap-2 font-normal normal-case tracking-normal"
                  value={counted}
                  max={allPapers.length}
                  valueText={`${counted} of ${allPapers.length}`}
                  tone={readFailed ? "caution" : "progress"}
                />
              )}
            </StepLabel>
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => (
                <TermToggle
                  key={category.key}
                  label={category.label}
                  id={category.id}
                  count={categoryCountOf(allPapers, scoped, group, category.key)}
                  arriving={!readFailed}
                  chosen={chosen.includes(category.key)}
                  color={colorOfKey(`${group}|${category.key}`)}
                  onClick={() => toggleIn(group, category.key)}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <StepLabel n={2}>Papers</StepLabel>
            <PaperPicker
              nameOf={titleFor}
              papers={scoped}
              picked={state.selection.Paper ?? []}
              colorFor={(id) => colorOfKey(`Paper|${id}`)}
              onToggle={(id) => toggleIn(PAPER, id)}
            />
          </div>
        )}
      </div>

      {/* legend + result controls */}
      <div className="mt-6 flex flex-col gap-3">
        <ApprovedSummary
          approved={approved}
          paperIds={allPapers.map((paper) => paper.paper_id)}
          titleFor={titleFor}
          nameOf={memberName}
          status={saved}
        />
        {approved.unfinished && (
          <p role="status" className="text-sm text-muted-foreground">
            {UNSEALED_MESSAGE}
          </p>
        )}
        {terms.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {terms.map((term) => (
              <TermChip
                key={term.key}
                color={colorOf(term)}
                onRemove={() => removeTerm(term)}
              >
                {term.label}
              </TermChip>
            ))}
            <button
              type="button"
              onClick={() => setState((current) => ({ ...current, selection: {} }))}
              className="text-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Clear
            </button>
          </div>
        )}
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="flex flex-col items-start">
            <h2 className="text-lg font-semibold text-foreground">
              {fmt(results.length)} {results.length === 1 ? "paper" : "papers"}
            </h2>
            {editable && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  disabled={!canSelectAll(selectableIds, ticked)}
                  onClick={() => setTicks(selectableIds, true)}
                  className={TEXT_BUTTON_CLASS}
                >
                  Select all
                </button>
                <button
                  type="button"
                  disabled={!canUnselectAll(selectableIds, ticked)}
                  onClick={() => setTicks(selectableIds, false)}
                  className={TEXT_BUTTON_CLASS}
                >
                  Unselect all
                </button>
              </div>
            )}
          </div>
          {approved.status === "ready" && (
            <div className="inline-flex items-center gap-1">
              <SegmentedControl
                className={QUIET_LEGEND}
                label="Papers shown"
                value={view}
                options={[
                  { value: "all", label: "All papers" },
                  { value: "approved", label: `Approved papers (${fmt(inCount)})` },
                ]}
                onChange={setView}
              />
              <InfoTip text={INFO.view} />
            </div>
          )}
          {terms.length > 1 && (
            <div className="inline-flex items-center gap-1">
              <SegmentedControl
                className={QUIET_LEGEND}
                label="Combine selections"
                value={state.combine}
                options={[
                  { value: "any", label: "Any selected" },
                  { value: "all", label: "All selected" },
                ]}
                onChange={(combine) => setState((current) => ({ ...current, combine }))}
              />
              <InfoTip text={INFO.combine} />
            </div>
          )}
          {terms.length > 0 && (
            <div className="inline-flex items-center gap-1">
              <SegmentedControl
                className={QUIET_LEGEND}
                label="Findings shown in open papers"
                value={state.onlySelection ? "sel" : "all"}
                options={[
                  { value: "sel", label: "Only my selection" },
                  { value: "all", label: "Whole paper" },
                ]}
                onChange={(value) => setState((current) => ({ ...current, onlySelection: value === "sel" }))}
              />
              <InfoTip text={INFO.findings} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            <Select
              aria-label="Sort papers"
              value={state.sort}
              onChange={(event) => setState((current) => ({ ...current, sort: event.target.value as SortMode }))}
              className="w-auto"
            >
              <option value="az">Sort: A–Z</option>
              <option value="matches">Sort: most matches</option>
              <option value="findings">Sort: most matching findings</option>
            </Select>
            {editable && (
              <>
                <RemovalDialog
                  open={editorOpen}
                  onClose={() => setEditorOpen(false)}
                  onConfirm={removeTicked}
                  title="Remove from the approved version"
                  subject={selectionSubject(selectedIds.map(titleFor))}
                  summary={
                    selectedIds.length === 0
                      ? "Every paper chosen is already removed in the latest version."
                      : `${formatOf(Math.max(inCount - selectedIds.length, 0), allPapers.length).text} papers stay approved. One reason covers every paper.`
                  }
                  nothingToRemove={selectedIds.length === 0}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  aria-disabled={actionDisabled}
                  className="aria-disabled:cursor-default aria-disabled:opacity-50"
                  onClick={() => {
                    if (!actionDisabled) setEditorOpen(true);
                  }}
                >
                  {removeLabel(selectedIds.length)}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* results */}
      <div className="mt-3 overflow-hidden rounded-lg border bg-white shadow-sm">
        {results.length === 0 && (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {effectiveView === "approved" && inCount === 0
              ? "No paper is in the approved version."
              : terms.length === 0
                ? "No papers to show."
                : `No ${effectiveView === "approved" ? "approved " : ""}papers contain ${state.combine === "all" ? "all of" : "any of"} the selection.`}
          </p>
        )}
        {results.map(({ paper, hits, findings }) => (
          <div key={paper.paper_id} className="border-b last:border-b-0">
          <div className={`flex items-center gap-2 pl-2 md:pl-3 ${isOpen.has(paper.paper_id) ? "bg-secondary/50" : ""}`}>
            {editable && !approved.removed.has(paper.paper_id) ? (
              <label className="grid h-10 w-8 shrink-0 cursor-pointer place-items-center">
                <input
                  type="checkbox"
                  checked={ticked.has(paper.paper_id)}
                  onChange={(event) => setTicks([paper.paper_id], event.target.checked)}
                  aria-label={`Select ${titleFor(paper.paper_id)}`}
                  className="h-4 w-4"
                />
              </label>
            ) : (
              <span className="grid h-10 w-8 shrink-0" aria-hidden />
            )}
            {approved.status === "ready" && <ApprovedIcon removed={approved.removed.has(paper.paper_id)} />}
            <span id={`${rowId}-${paper.paper_id}-name`} className="min-w-0 max-w-[60%] shrink-0 break-words py-3 text-[15px] font-semibold">
              <PaperLink topicId={topicId} paperId={paper.paper_id} />
            </span>
            <button
              type="button"
              aria-expanded={isOpen.has(paper.paper_id)}
              id={`${rowId}-${paper.paper_id}-row`}
              aria-labelledby={`${rowId}-${paper.paper_id}-name ${rowId}-${paper.paper_id}-row`}
              onClick={() => toggleOpen(paper.paper_id)}
              className="group flex min-w-0 flex-1 items-center gap-3 self-stretch pr-3 text-left transition-colors hover:bg-secondary/50 md:pr-4"
            >
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
                {approved.removed.has(paper.paper_id) && (
                  <Chip family="grey" className="shrink-0">
                    Removed
                  </Chip>
                )}
                {hits.length > 0 && (
                  <span className="flex flex-wrap items-center gap-1" aria-label="Contains">
                    {hits.map(({ term, count }) => (
                      <span
                        key={term.key}
                        title={`${term.label} · ${count} ${count === 1 ? "finding" : "findings"}`}
                        className="h-3.5 w-3.5 rounded-full ring-2 ring-white"
                        style={{ backgroundColor: colorOf(term).dot }}
                      />
                    ))}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {terms.length > 0 ? (
                  <>
                    <span className="font-semibold text-foreground">{findings}</span>
                    <span className="hidden sm:inline"> of {paper.row_count} findings</span>
                    <span className="sm:hidden">/{paper.row_count}</span>
                  </>
                ) : (
                  <>
                    {paper.row_count}
                    <span className="hidden sm:inline"> findings</span>
                  </>
                )}
              </span>
              <ChevronRight
                className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:text-foreground ${
                  isOpen.has(paper.paper_id) ? "rotate-90" : ""
                }`}
                aria-hidden
              />
            </button>
          </div>
          {isOpen.has(paper.paper_id) && (
            <div className="border-t bg-secondary/50">
              {approved.removed.has(paper.paper_id) && (
                <RemovedPaper
                  removal={approved.removed.get(paper.paper_id)!}
                  nameOf={memberName}
                  onPutBack={editable ? () => putBack(paper.paper_id) : undefined}
                />
              )}
              {renderPaper(paper.paper_id)}
            </div>
          )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Shape and colour both differ: a filled disc is in the approved version, a hollow ring is removed. */
function ApprovedIcon({ removed }: { removed: boolean }) {
  const label = removed ? "Removed from the approved version" : "In the approved version";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`box-border h-3 w-3 shrink-0 rounded-full border-2 ${
        removed ? "border-mc-alert-border bg-white" : "border-mc-fill-solid bg-mc-fill-solid"
      }`}
    />
  );
}

/* ----------------------------------------------------------- paper picker */

function PaperPicker({
  nameOf,
  papers,
  picked,
  colorFor,
  onToggle,
}: {
  nameOf: (paperId: string) => string;
  papers: PaperIndex[];
  picked: string[];
  colorFor: (paperId: string) => TermColor | undefined;
  onToggle: (paperId: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <Combobox<PaperIndex>
        ref={input}
        aria-label="Add a paper"
        items={papers.filter((paper) => !picked.includes(paper.paper_id))}
        itemKey={(paper) => paper.paper_id}
        itemLabel={(paper) => nameOf(paper.paper_id)}
        renderItem={(paper) => (
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{nameOf(paper.paper_id)}</span>
          </span>
        )}
        value={null}
        onChange={(id) => id && onToggle(id)}
        placeholder="Add a paper"
        openOn="focus"
        emptyLabel="No papers match"
        className="md:w-96"
      />
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {picked.map((id) => {
            return (
              <TermChip
                key={id}
                color={colorFor(id)}
                onRemove={() => {
                  onToggle(id);
                  // The last pick's removal leaves no Chip to take focus.
                  if (picked.length === 1) input.current?.focus();
                }}
              >
                {nameOf(id)}
              </TermChip>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TermChip({ color, onRemove, children }: { color?: TermColor; onRemove: () => void; children: string }) {
  return (
    <Chip family="grey" onRemove={onRemove} className="inline-flex max-w-full items-center">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {color && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color.dot }} />}
        <span className="min-w-0 truncate">{children}</span>
      </span>
    </Chip>
  );
}
