import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnalysisMeasure_Kind, AnalysisSpec_Part, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { Button, Notice, useToast } from "@metacensus/library-ui";
import { pulse } from "../chat/focused";
import { changeOf, type SectionProps } from "../shell/section";
import { countsChange } from "../spec/counts";
import { measureChange } from "../spec/measure";
import { contentOf, isComplete, type SpecContent, type SpecPatch } from "../spec/model";
import { PART_NAMES } from "../spec/parts";
import { writeFailure } from "../spec/write";
import { AgentMark } from "./AgentMark";
import { selectionChange } from "./drops";
import { PartEditor } from "./PartEditor";
import { PapersLine } from "./PapersLine";
import { PartsList } from "./PartsList";
import { CLAUSES, chosenKey, fieldName, filterText, panelChange, panelSelection, refusedAlert, refusedOf, slotFilter, staleAlert, staleOf, takenBy, unreadOf, VALUES, type Chosen, type Slot } from "./model";
import { savedBy } from "./save";
import { useRunData } from "./useRunData";

/** The id of Your data's Counts control, which Run's Go to Counts focuses. */
export const COUNTS_CONTROL = "wb-counts";

/** The member's half of the plan: a list of its parts in three groups, and beside it the editor of the part chosen. A filter's edits count in the lines as they are ticked and are written once, by Done. A part a proposal changes shows the proposed state, and what it was; at rest, `marks` dots what the live proposal touches and marks what the agent set. */
const YourData = ({ topicId, view, spec, chat, proposed, marks }: SectionProps) => {
  const selection = view.content.selection;
  const was = spec.latest && spec.latest.selection;
  const { data, error } = useRunData(topicId, selection);
  const [failure, setFailure] = useState<string>();
  const [note, setNote] = useState<string>();
  /** The last measure chosen and not yet saved: the control shows it until the last measure write settles. */
  const [pendingMeasure, setPendingMeasure] = useState<AnalysisMeasure_Kind>();
  const measuring = useRef(0);
  const toast = useToast();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** The section's one write: `change` is worked out from what the write before it left, never from a previewed proposal,
   *  and its note shows unless the write meets a newer revision. Its failure shows in the section, or, once the section
   *  has unmounted, as a toast wherever the member is. */
  const edit = (change: (content: SpecContent) => { patch: SpecPatch; note?: string }) => {
    setFailure(undefined);
    setNote(undefined);
    let told: string | undefined;
    return spec
      .write((content) => {
        const { patch, note } = change(content);
        told = note;
        return patch;
      })
      .then((outcome) => {
        if (outcome.kind !== "stale") setNote(told);
      })
      .catch((cause: unknown) => {
        const text = writeFailure(cause);
        if (mounted.current) setFailure(text);
        else toast.show({ title: "Your data", body: text, tone: "problem" });
      });
  };
  const select = (change: (selection: AnalysisSelection) => Partial<AnalysisSelection>) =>
    void edit((content) => selectionChange(content, data, content.selection ? change(content.selection) : {}));
  /** What a panel's Done writes: the clause or filter it changed, over what the spec holds now. */
  const commit = (slot: Slot) => (opened: AnalysisFilter | undefined, working: AnalysisFilter) =>
    select((saved) => {
      if (slot.kind === "clause") {
        const next = panelChange(slotFilter(saved, slot), opened, working, takenBy(saved, slot));
        return next ? { [slot.clause]: next } : {};
      }
      const next = panelChange(slotFilter(saved, slot), opened, working, takenBy(saved, slot));
      if (!next) return {};
      return { filters: slot.kind === "add" ? [...saved.filters, next] : saved.filters.map((filter) => (filter.field === slot.field ? next : filter)) };
    });
  const setMeasure = (measure: AnalysisMeasure_Kind) => {
    setPendingMeasure(measure);
    measuring.current++;
    void edit((content) => measureChange(content, measure)).finally(() => {
      if (--measuring.current === 0) setPendingMeasure(undefined);
    });
  };
  const filters = selection?.filters ?? [];
  const unread = data ? unreadOf(data, selection) : new Set<string>();
  const stale = staleOf(data, selection);
  /** One save: every clause, filter and counts field the run's frame lacks, removed together, since the API refuses a save that leaves any. */
  const removeStale = () =>
    select((saved) => ({
      ...Object.fromEntries(stale.flatMap((item) => (item.kind === "clause" ? [[item.clause, undefined]] : []))),
      filters: saved.filters.filter((filter) => !stale.some((item) => item.kind === "filter" && item.field === filter.field)),
      ...(stale.some((item) => item.kind === "counts") ? { counts: undefined } : {}),
    }));
  const includeDerived = selection?.includeDerived ?? false;
  const root = useRef<HTMLElement>(null);
  /** The part whose editor is open, and the filter it opened on beside the filter as it is ticked now. */
  const [chosen, setChosen] = useState<Chosen>();
  const [draft, setDraft] = useState<{ opened: AnalysisFilter | undefined; working: AnalysisFilter | undefined }>({ opened: undefined, working: undefined });
  // With no data set read, no editor stays open and its draft goes with it.
  if (!data && chosen && chosen.kind !== "measure" && chosen.kind !== "values") setChosen(undefined);
  const slot: Slot | undefined = chosen && (chosen.kind === "clause" || chosen.kind === "filter" || chosen.kind === "add") ? chosen : undefined;
  /** The selection the lines count: what Done would save, so a tick moves them before anything is written. */
  const shown = slot ? panelSelection(selection, slot, draft.opened, draft.working) : selection;
  const choose = (next: Chosen) => {
    if (chosen && chosenKey(chosen) === chosenKey(next)) return close();
    const opened = next.kind === "clause" || next.kind === "filter" || next.kind === "add" ? slotFilter(selection, next) : undefined;
    setDraft({ opened, working: opened });
    setChosen(next);
  };
  /** Closes the editor, which discards a draft, and returns focus to the part's line. */
  const close = () => {
    if (chosen) root.current?.querySelector<HTMLElement>(`[data-part="${chosenKey(chosen)}"]`)?.focus();
    setChosen(undefined);
  };
  /** Done: the one write a filter's editor makes, and only for a changed filter with a value. */
  const done = () => {
    const saved = savedBy(draft.opened, draft.working);
    if (slot && saved) commit(slot)(draft.opened, saved);
    close();
  };
  const titleOf = (part: Chosen): string =>
    part.kind === "clause"
      ? (CLAUSES.find(([key]) => key === part.clause)?.[1] ?? part.clause)
      : part.kind === "filter"
        ? fieldName(data, part.field)
        : part.kind === "add"
          ? "Add filter"
          : part.kind === "measure"
            ? PART_NAMES[AnalysisSpec_Part.Measure]
            : part.kind === "counts"
              ? PART_NAMES[AnalysisSpec_Part.Counts]
              : part.kind === "tally"
                ? PART_NAMES[AnalysisSpec_Part.Tally]
                : PART_NAMES[AnalysisSpec_Part.Derived];
  const mark = (part: AnalysisSpec_Part, key: string | undefined, before: string) =>
    changeOf(proposed, part, key) ? { was: before } : undefined;
  const rest = (part: AnalysisSpec_Part, key = "") => ({
    pending: Boolean(changeOf(marks?.pending, part, key)),
  });
  /** The agent's mark on a part it set, unless a proposal previews the part, which shows the proposal beside the saved revision's `was`. `text` says the part as its line does. */
  const agent = (part: AnalysisSpec_Part, key: string, text: (selection: AnalysisSelection | undefined) => string): ReactNode => {
    const set = marks?.set?.(part, key);
    if (!set || changeOf(proposed, part, key)) return undefined;
    const was = text(contentOf(set.before).selection);
    const label = part === AnalysisSpec_Part.Filter ? fieldName(data, key) : PART_NAMES[part];
    return (
      <AgentMark
        revision={set.revision}
        by={set.by}
        was={was === "Not set" ? "not set" : was}
        why={set.why}
        onAsk={(line) => {
          pulse(line);
          chat.explain({ element: label, text: text(selection) });
        }}
      />
    );
  };
  const refusals = [...CLAUSES.map(([key, label]) => ({ label, filter: selection?.[key] })), ...filters.map((filter) => ({ label: fieldName(data, filter.field), filter }))].flatMap(
    ({ label, filter }) => {
      const refused = filter ? refusedOf(data, filter) : [];
      return refused.length > 0 ? [{ label, refused }] : [];
    },
  );


  return (
    <section ref={root} aria-label="Your data" className="flex min-w-0 flex-col gap-3">
      {failure && <Notice tone="problem">{failure}</Notice>}
      {stale.length > 0 && (
        <Notice tone="problem">
          <p>{staleAlert(stale, (field) => fieldName(data, field))}</p>
          <Button variant="text" onClick={removeStale}>
            Remove {stale.length === 1 ? "it" : "them"}
          </Button>
        </Notice>
      )}
      {refusals.length > 0 && <Notice tone="problem">{refusedAlert(refusals)}</Notice>}
      {note && <Notice tone="info">{note}</Notice>}
      {Boolean(error) && <Notice tone="problem">The data set's values could not be read, so counts and new filters are not shown.</Notice>}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <PartsList
            data={data}
            selection={selection}
            shown={shown}
            was={was}
            ready={isComplete(view.content)}
            unread={unread}
            stale={new Set(stale.map((item) => item.field))}
            chosen={chosen}
            onChoose={choose}
            proposed={mark}
            rest={rest}
            agent={agent}
            countsId={COUNTS_CONTROL}
          />
          <PapersLine topicId={topicId} data={data} shown={shown} />
        </div>
        <PartEditor
          key={chosen ? chosenKey(chosen) : "none"}
          chosen={chosen}
          title={chosen ? titleOf(chosen) : ""}
          data={data}
          selection={selection}
          draft={draft}
          onWorking={(working) => setDraft((held) => ({ ...held, working }))}
          onDone={done}
          onRemove={
            chosen?.kind === "filter"
              ? () => {
                  const { field } = chosen;
                  select((saved) => ({ filters: saved.filters.filter((other) => other.field !== field) }));
                  setChosen(undefined);
                }
              : undefined
          }
          onDiscard={close}
          measure={{ value: pendingMeasure ?? selection?.measure ?? null, onChange: setMeasure }}
          counts={{ comparability: view.content.comparability, topicId, onSave: (counts, removed) => edit((content) => ({ patch: countsChange(content, counts, removed) })) }}
          onTally={(tally) => select(() => ({ tally }))}
          values={{ value: includeDerived ? "derived" : "reported", onChange: (chosen) => select(() => ({ includeDerived: chosen === "derived" })) }}
        />
      </div>
    </section>
  );
};

export default YourData;
