import { runLabel } from "./runModel";
import { useSelectedRun } from "./runQueries";

/** The run this page reads, named as the run picker names it. */
export function RunName({ topicId }: { topicId: string }) {
  const run = useSelectedRun(topicId).data;
  if (!run) return null;
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      Run: <span className="text-foreground">{runLabel(run)}</span>
    </p>
  );
}
