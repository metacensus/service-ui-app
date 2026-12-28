import { useState, type ReactNode } from "react";
import type { Analysis, AnalysisSpec } from "@metacensus/library-api";
import { Button, Checkbox } from "@metacensus/library-ui";
import { formatDateTime } from "@/lib/date";
import { cn } from "@/lib/utils";
import { useTopicPapers } from "@/features/papers";
import { useUsers } from "@/features/members";
import { memberLabel } from "../memberLabel";
import { findingsOf, notPoolableOnly, valueParts } from "../result/model";
import { isRunning } from "../run/queries";
import { Section, type SectionProps } from "../shell/section";
import { AllResults } from "./AllResults";
import { comparable, historyRows, modelIn, type Numbered } from "./history";
import { useRevisions } from "./revisions";
import { DRAFT, type ShelfState } from "./useShelf";

export type ShelfTab = {
  id: string;
  /** "Result 2". */
  title: string;
  /** The pooling step's model, once its revision is read, where the result holds one estimate. */
  model: string | undefined;
  value: string;
  /** "+1 more", where the result holds estimates beyond the one it reads as. */
  more: string;
  running: boolean;
  notPoolable: boolean;
  comparable: boolean;
};

/** One tab per analysis of the exploration, numbered oldest first, each naming its model once its revision is read, where it holds one estimate. */
export const shelfTabs = (analyses: readonly Analysis[], revision: (analysis: Analysis) => AnalysisSpec | undefined = () => undefined): ShelfTab[] =>
  analyses.map((analysis, i) => {
    const findings = findingsOf(analysis.findings);
    return {
      id: analysis.id,
      title: `Result ${i + 1}`,
      model: findings.estimates.length > 1 ? undefined : modelIn({ analysis, revision: revision(analysis) }),
      ...valueParts(analysis),
      running: isRunning(analysis),
      notPoolable: notPoolableOnly(findings),
      comparable: comparable(analysis),
    };
  });

export type ShelfViewProps = {
  tabs: readonly ShelfTab[];
  /** The tab in view: an analysis's id, or `DRAFT`. */
  selected: string | undefined;
  onSelect: (id: string) => void;
  /** The latest revision, while no analysis has run it. */
  draft: number | undefined;
  ticked: readonly string[];
  onTicked: (ids: readonly string[]) => void;
  /** How many can be compared at once. */
  most: number;
  onCompare: () => void;
  onAllResults: () => void;
  /** What the Results section holds beneath the tabs: the open result, or the comparison. */
  children?: ReactNode;
};

// The tabs and their checkboxes are drawn in two layers of cells of one fixed
// width, since a tablist holds only tabs: each checkbox sits in the gutter
// before its tab, clear of it, so neither covers the other's target.
const CELL = "h-24 w-56 shrink-0";
const TAB = "ml-9 h-24 w-[188px] shrink-0";

// stand-in: https://github.com/metacensus/library-ui/issues/612
/** Tabs that each hold a title over a value line, a running one with a progress
 *  line beneath; each shows a checkbox on hover or focus, ticked to compare. */
export function ShelfView({ tabs, selected, onSelect, draft, ticked, onTicked, most, onCompare, onAllResults, children }: ShelfViewProps) {
  const [near, setNear] = useState<string>();
  const tab = (id: string, title: string, value: string, extra?: { model?: string; more?: string; running?: boolean; notPoolable?: boolean }) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={id === selected}
      onClick={() => onSelect(id)}
      onMouseEnter={() => setNear(id)}
      onFocus={() => setNear(id)}
      className={cn(
        TAB,
        "relative flex flex-col items-start border-b-2 border-transparent px-3 pt-1 pb-2 text-left",
        id === selected && "border-(--mc-ink)",
      )}
    >
      <span className="w-full shrink-0 text-sm font-semibold break-words">{[title, extra?.model].filter(Boolean).join(" · ")}</span>
      <span className="flex shrink-0 flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-(--mc-ink-secondary)">
        {extra?.notPoolable && <span data-marker="not-poolable" aria-hidden="true" className="size-2.5 rounded-full border-2 border-dashed border-current" />}
        <span>{value}</span>
        {extra?.more && <span className="w-full">{extra.more}</span>}
      </span>
      {extra?.running && (
        <span
          role="progressbar"
          aria-label={`${title} progress`}
          className="absolute inset-x-3 bottom-0.5 h-0.5 animate-pulse rounded"
          style={{ background: "var(--wb-agent)" }}
        />
      )}
    </button>
  );
  return (
    <Section
      title="Results"
      actions={
        tabs.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" size="compact" disabled={ticked.length < 2} onClick={onCompare}>
              Compare
            </Button>
            <Button variant="text" size="compact" onClick={onAllResults}>
              All results ({tabs.length})
            </Button>
          </div>
        )
      }
    >
      {tabs.length === 0 ? (
        // Holds the tabs' height, so the sections beneath keep their place when the first result arrives.
        <div aria-hidden="true" className="box-content h-24 border-b border-(--mc-hairline)" />
      ) : (
          <div className="flex flex-wrap items-end gap-4 border-b border-(--mc-hairline)">
            <div className="relative min-w-56 flex-1" onMouseLeave={() => setNear(undefined)}>
              <div role="tablist" aria-label="Results" className="flex flex-wrap gap-1">
                {tabs.map((t) => tab(t.id, t.title, t.value, t))}
                {draft !== undefined && tab(DRAFT, "Draft", `rev ${draft} · not run`)}
              </div>
              <div role="group" aria-label="Results to compare" className="pointer-events-none absolute inset-0 flex flex-wrap gap-1">
                {tabs.map((t) => {
                  const on = ticked.includes(t.id);
                  return (
                    <div key={t.id} className={CELL}>
                      <Checkbox
                        label={<span className="sr-only">Compare {t.title}</span>}
                        checked={on}
                        disabled={!t.comparable || (!on && ticked.length >= most)}
                        onChange={(event) => onTicked(event.target.checked ? [...ticked, t.id] : ticked.filter((id) => id !== t.id))}
                        className={cn(
                          "pointer-events-auto mt-2 ml-2 w-fit",
                          on || near === t.id ? "opacity-100" : "opacity-0 hover:opacity-100 focus-within:opacity-100",
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
      )}
      {children}
    </Section>
  );
}

/** The latest revision while it has no run of its own, once the exploration has any: what the Draft tab holds. */
export const draftRevision = (latest: number | undefined, analyses: readonly Analysis[]) =>
  latest !== undefined && analyses.length > 0 && !analyses.some((a) => a.specRevision === latest) ? latest : undefined;

/** The Results section: one tab per run of this exploration, a Draft tab while the
 *  latest revision has not been run, every result in a drawer, and beneath the
 *  tabs `children`, the open result or the comparison. */
const Shelf = ({ topicId, spec, shelf, children }: SectionProps & { shelf: ShelfState; children?: ReactNode }) => {
  const revision = useRevisions(topicId, shelf.analyses);
  const [open, setOpen] = useState(false);
  const { name } = useTopicPapers(topicId);
  const users = useUsers();
  const latest = spec.latest?.revision;
  const draft = draftRevision(latest, shelf.analyses);
  const numbered: Numbered[] = shelf.analyses.map((analysis, i) => ({ analysis, number: i + 1, revision: revision(analysis) }));
  const compare = () => {
    setOpen(false);
    shelf.compare(true);
  };
  return (
    <>
      <ShelfView
        tabs={shelfTabs(shelf.analyses, revision)}
        selected={shelf.draft ? DRAFT : shelf.selected?.id}
        onSelect={shelf.select}
        draft={draft}
        ticked={shelf.ticked}
        onTicked={shelf.setTicked}
        most={shelf.most}
        onCompare={compare}
        onAllResults={() => setOpen(true)}
      >
        {children}
      </ShelfView>
      <AllResults
        open={open}
        onClose={() => setOpen(false)}
        rows={historyRows(
          numbered,
          name,
          (userId) => memberLabel(users, userId),
          formatDateTime,
        )}
        comparable={new Set(shelf.analyses.filter(comparable).map((a) => a.id))}
        ticked={shelf.ticked}
        onTicked={shelf.setTicked}
        most={shelf.most}
        onCompare={compare}
      />
    </>
  );
};

export default Shelf;
