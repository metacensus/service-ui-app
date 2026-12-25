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
import { useRouterLink } from "@/lib/routerLink";
import { PaperLink } from "@/features/papers";
import type { Run } from "@metacensus/library-api";
import { pickerRuns, runLabel, runSelection, sortedEntries, type ResultsEntry } from "./runModel";
import { runSearch, runsQuery, useResultsIndex, useRunParam, useSortParam, type TitleSort } from "./runQueries";
import { useLocation, useNavigate } from "@tanstack/react-router";

/** The path of the topic's results index; `runId` keeps a chosen run and `sort` its order. */
export const resultsIndexPath = (topicId: string, runId?: string, sort?: TitleSort) =>
  `/topics/${topicId}/topic-review/results${runSearch(runId, sort)}`;

/** A paper's results path keeps the chosen run and the index's order, which its Previous and Next follow. */
const resultsPaperPath = (topicId: string, paperId: string, runId?: string, sort?: TitleSort) =>
  `/topics/${topicId}/topic-review/results/${paperId}${runSearch(runId, sort)}`;

/** Chooses the run this page reads, by its name and the day it was recorded. */
export function RunPicker({ topicId }: { topicId: string }) {
  const runs = useQuery(runsQuery(topicId)).data ?? [];
  const runId = useRunParam();
  const selected = runSelection(runs, runId).run;
  const sort = useSortParam();
  const pathname = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  const navigate = useNavigate();
  if (runs.length === 0 || (runs.length === 1 && selected?.id === runs[0]!.id)) return null;
  const { named, earlier } = pickerRuns(runs);
  const options = (list: Run[]) =>
    list.map((run) => (
      <option key={run.id} value={run.id}>
        {runLabel(run)}
      </option>
    ));
  return (
    <Field>
      <Label htmlFor="extraction-run">Run</Label>
      <Select id="extraction-run" value={selected?.id ?? ""} onChange={(event) => void navigate({ to: pathname + runSearch(event.target.value, sort) })}>
        {!selected && (
          <option value="" disabled>
            {runId ? "Unknown run" : "No sealed run"}
          </option>
        )}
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
  const pathname = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  const navigate = useNavigate();
  if (error) return <ErrorState onRetry={refetch}>The papers with results could not be loaded.</ErrorState>;
  if (isPending || !data) return <LoadingState label="Loading the papers with results" />;
  if (data.length === 0) return <EmptyState title="No results yet">This run holds no results.</EmptyState>;
  const columns: DataTableColumn<ResultsEntry>[] = [
    {
      key: "paper",
      header: "Paper",
      value: (row) => row.name,
      sortable: true,
      render: (row) => <PaperLink topicId={topicId} paperId={row.paperId} href={resultsPaperPath(topicId, row.paperId, runId, sort)} />,
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">Search papers by name.</p>
      <DataTable
        label="Papers with results"
        filterLabel="Search papers by name"
        rows={data}
        columns={columns}
        rowKey={(row) => row.paperId}
        sort={sort && { column: "paper", direction: sort }}
        onSortChange={(next) => void navigate({ to: pathname + runSearch(runId, next?.direction), replace: true })}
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
    const to = link(resultsPaperPath(topicId, entry.paperId, runId, sort));
    return (
      <Button variant="text" className="min-w-0 max-w-full" href={to.href} {...to.linkProps}>
        <span className="truncate">
          {label}: {entry.name}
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
