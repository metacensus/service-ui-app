import { useMemo, useState } from "react";
import { Button, CheckboxGroup, Popover, SearchInput } from "@metacensus/library-ui";
import { byPaperName, useTopicPapers } from "@/features/papers";

/** Past this many papers the checkboxes fold into a popover with a search. */
export const FOLDS_PAST = 8;

type Left = { frameKey: string | undefined; ids: ReadonlySet<string> };

/** The papers of a frame that are shown: all but those `left` holds for that frame, which a different frame forgets. */
export const shownOf = (left: Left, frameKey: string | undefined, paperIds: readonly string[]): Set<string> =>
  new Set(paperIds.filter((id) => left.frameKey !== frameKey || !left.ids.has(id)));

/**
 * The papers of a frame that are shown, all of them to start. What is kept is the papers left out, so a paper that
 * arrives as results are read is shown, and a different frame starts again from all of its papers.
 */
export function useShownPapers(frameKey: string | undefined, paperIds: readonly string[]) {
  const [left, setLeft] = useState<Left>({ frameKey, ids: new Set() });
  const shown = useMemo(() => shownOf(left, frameKey, paperIds), [left, frameKey, paperIds]);
  const show = (next: ReadonlySet<string>) => setLeft({ frameKey, ids: new Set(paperIds.filter((id) => !next.has(id))) });
  return [shown, show] as const;
}

/** The checkboxes of `papers`, ticked where `shown`; a change reports the whole shown set, papers not listed kept as they were. */
function Choices({
  papers,
  shown,
  label,
  onChange,
}: {
  papers: readonly { id: string; name: string }[];
  shown: ReadonlySet<string>;
  label: string;
  onChange: (next: Set<string>) => void;
}) {
  return (
    <CheckboxGroup
      label={label}
      options={papers.map((paper) => ({ value: paper.id, label: paper.name }))}
      value={papers.filter((paper) => shown.has(paper.id)).map((paper) => paper.id)}
      onChange={(ticked) => {
        const listed = new Set(papers.map((paper) => paper.id));
        onChange(new Set([...[...shown].filter((id) => !listed.has(id)), ...ticked]));
      }}
    />
  );
}

/** Which papers of a frame the page counts over: a checkbox each, named by its cite, folded into a searchable popover when there are many. */
export function PapersFilter({
  topicId,
  paperIds,
  shown,
  onChange,
}: {
  topicId: string;
  paperIds: readonly string[];
  shown: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}) {
  const { name } = useTopicPapers(topicId);
  const [query, setQuery] = useState("");
  const papers = useMemo(() => paperIds.map((id) => ({ id, name: name(id) })).sort(byPaperName), [paperIds, name]);
  if (papers.length === 0) return null;

  const heading = `Papers · ${shown.size} of ${papers.length} shown`;
  const folded = papers.length > FOLDS_PAST;
  const needle = query.trim().toLowerCase();
  const listed = folded ? papers.filter((paper) => paper.name.toLowerCase().includes(needle)) : papers;
  const all = () => onChange(new Set(paperIds));
  const none = () => onChange(new Set());

  const buttons = (
    <div className="flex gap-2">
      <Button variant="text" disabled={shown.size === papers.length} onClick={all}>
        All
      </Button>
      <Button variant="text" disabled={shown.size === 0} onClick={none}>
        None
      </Button>
    </div>
  );

  return (
    <div className="mt-6 flex flex-wrap items-start gap-x-4 gap-y-2" data-testid="papers-filter">
      {folded ? (
        <Popover trigger={heading} align="start" className="w-96 max-w-[calc(100vw-2rem)]">
          <div className="flex flex-col gap-3">
            <SearchInput aria-label="Search papers" placeholder="Search papers" value={query} onChange={setQuery} />
            {buttons}
            {listed.length > 0 ? (
              <div className="max-h-72 overflow-y-auto">
                <Choices label="Papers shown" papers={listed} shown={shown} onChange={onChange} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No paper matches.</p>
            )}
          </div>
        </Popover>
      ) : (
        <>
          <Choices label={heading} papers={listed} shown={shown} onChange={onChange} />
          {buttons}
        </>
      )}
    </div>
  );
}
