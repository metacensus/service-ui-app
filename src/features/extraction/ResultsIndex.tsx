import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  Select,
  type DataTableColumn,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { formatDate } from "@/lib/date";
import { usePathname, useRouter } from "@/lib/next-navigation-compat";
import { useRouterLink } from "@/lib/routerLink";
import type { Run } from "@metacensus/library-api";
import { pickerRuns, selectRun, sortedEntries, type ResultsEntry } from "./runModel";
import { runSearch, runsQuery, useResultsIndex, useRunParam, useSortParam, type TitleSort } from "./runQueries";

/** The path of the topic's results index; `runId` keeps a chosen run and `sort` its order. */
export const resultsIndexPath = (topicId: string, runId?: string, sort?: TitleSort) =>
  `/topics/${topicId}/topic-review/results${runSearch(runId, sort)}`;

/** A paper's path keeps the chosen run and the index's order, which its Previous and Next follow. */
const paperPath = (topicId: string, paperId: string, runId?: string, sort?: TitleSort) =>
  `/topics/${topicId}/topic-review/results/${paperId}${runSearch(runId, sort)}`;

/** Chooses the run this page reads, by its name and the day it was recorded. */
export function RunPicker({ topicId }: { topicId: string }) {
  const runs = useQuery(runsQuery(topicId)).data ?? [];
  const selected = selectRun(runs, useRunParam());
  const sort = useSortParam();
  const pathname = usePathname();
  const router = useRouter();
  if (runs.length < 2 || !selected) return null;
  const { named, earlier } = pickerRuns(runs);
  const options = (list: Run[]) =>
    list.map((run) => (
      <option key={run.id} value={run.id}>
        {run.recorded ? `${run.name}, ${formatDate(run.recorded)}` : run.name}
      </option>
    ));
  return (
    <Field>
      <Label htmlFor="extraction-run">Run</Label>
      <Select id="extraction-run" value={selected.id} onChange={(event) => router.push(pathname + runSearch(event.target.value, sort))}>
        {options(named)}
        {earlier.length > 0 && <optgroup label="Earlier loads">{options(earlier)}</optgroup>}
      </Select>
    </Field>
  );
}

/** Every paper the chosen run holds results for, each opening its results. */
export function ResultsIndex({ topicId }: { topicId: string }) {
  const { data, error, isPending, refetch } = useResultsIndex(topicId);
  const runId = useRunParam();
  const sort = useSortParam();
  const pathname = usePathname();
  const router = useRouter();
  const link = useRouterLink();
  if (error) return <ErrorState onRetry={refetch}>The papers with results could not be loaded.</ErrorState>;
  if (isPending || !data) return <LoadingState label="Loading the papers with results" />;
  if (data.length === 0) return <EmptyState title="No results yet">This run holds no results.</EmptyState>;
  const columns: DataTableColumn<ResultsEntry>[] = [
    {
      key: "title",
      header: "Title",
      value: (row) => row.title,
      sortable: true,
      render: (row) => {
        const to = link(paperPath(topicId, row.paperId, runId, sort));
        return (
          <a
            className="font-semibold text-mc-ink-accent underline decoration-mc-line-accent underline-offset-2 hover:decoration-mc-ink-accent"
            href={to.href}
            {...to.linkProps}
          >
            {row.title}
          </a>
        );
      },
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">Search papers by title.</p>
      <DataTable
        label="Papers with results"
        filterLabel="Search papers by title"
        rows={data}
        columns={columns}
        rowKey={(row) => row.paperId}
        sort={sort && { column: "title", direction: sort }}
        onSortChange={(next) => router.replace(pathname + runSearch(runId, next?.direction))}
        // A single column leaves the Columns menu nothing to choose; the browser spec holds that no Columns button shows.
        className="[&_.mc-data-table-toolbar>:last-child]:hidden"
      />
    </div>
  );
}

/** The previous and next paper in the index's order, around `paperId`. */
export function ResultsPager({ topicId, paperId }: { topicId: string; paperId: string }) {
  const entries = useResultsIndex(topicId).data ?? [];
  const runId = useRunParam();
  const sort = useSortParam();
  const link = useRouterLink();
  const ordered = sortedEntries(entries, sort);
  const at = ordered.findIndex((e) => e.paperId === paperId);
  if (at < 0) return null;
  const step = (label: string, entry: ResultsEntry | undefined) => {
    if (!entry) return null;
    const to = link(paperPath(topicId, entry.paperId, runId, sort));
    return (
      <Button variant="text" className="min-w-0 max-w-full" href={to.href} {...to.linkProps}>
        <span className="truncate">
          {label}: {entry.title}
        </span>
      </Button>
    );
  };
  return (
    <nav aria-label="Papers with results" className="flex flex-wrap justify-between gap-3">
      {step("Previous", ordered[at - 1])}
      {step("Next", ordered[at + 1])}
    </nav>
  );
}
