import { Label, Select } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import type { Run } from "@metacensus/library-api";
import { pickerRuns, runLabel, runSelection } from "./runModel";
import { runSearch, useRunParam, useSortParam } from "./runQueries";
import { runsQuery } from "./queries";
import { useNavigate } from "@tanstack/react-router";

/** The one control of the run an Extraction page reads: a choice between runs, the run's name when
 *  the topic's one run is the selected one, nothing when there is none. `to` is the path a chosen run opens. */
export function RunControl({ topicId, to }: { topicId: string; to: string }) {
  const runs = useQuery(runsQuery(topicId)).data ?? [];
  const runId = useRunParam();
  const selected = runSelection(runs, runId).run;
  const sort = useSortParam();
  const navigate = useNavigate();
  if (runs.length === 0) return null;
  // A lone run that is not the selected one, an unsealed run, is chosen from the list.
  if (runs.length === 1 && selected?.id === runs[0]!.id)
    return (
      <p className="text-sm text-muted-foreground">
        Run: <span className="text-foreground">{runLabel(runs[0])}</span>
      </p>
    );
  const { named, earlier } = pickerRuns(runs);
  const options = (list: Run[]) =>
    list.map((run) => (
      <option key={run.id} value={run.id}>
        {runLabel(run)}
      </option>
    ));
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Label htmlFor="extraction-run">Run</Label>
      <Select
        id="extraction-run"
        className="w-auto max-w-full"
        value={selected?.id ?? ""}
        onChange={(event) => void navigate({ to: to + runSearch(event.target.value, sort) })}
      >
        {!selected && (
          <option value="" disabled>
            {runId ? "Unknown run" : "No sealed run"}
          </option>
        )}
        {options(named)}
        {earlier.length > 0 && <optgroup label="Earlier loads">{options(earlier)}</optgroup>}
      </Select>
    </div>
  );
}
