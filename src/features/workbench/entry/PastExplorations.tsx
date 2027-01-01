import { useState } from "react";
import { format } from "date-fns";
import { EmptyState, ErrorState, LoadingState, Choice } from "@metacensus/library-ui";
import { useSelf } from "@/hooks/useGetUserId";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import { forWhose, sandboxLabel, type Exploration, type Whose } from "./model";
import { useDataSets } from "./useDataSets";
import { useExplorations } from "./useExplorations";
import { Link } from "@tanstack/react-router";

const VIEWS = [
  { value: "yours", label: "Yours" },
  { value: "everyones", label: "Everyone's" },
] as const;

const resultsWords = (n: number) => (n === 0 ? "No results" : `${n} result${n === 1 ? "" : "s"}`);

const dateOf = (recorded: string | undefined) => {
  const date = recorded ? new Date(recorded) : undefined;
  return date && !Number.isNaN(date.getTime()) ? format(date, "d MMM yyyy") : undefined;
};

const Row = ({ topicId, exploration, dataSet, owner }: { topicId: string; exploration: Exploration; dataSet: string; owner: string }) => {
  const sandbox = exploration.sandbox && sandboxLabel(exploration.sandbox);
  const meta = [
    dataSet,
    sandbox ?? "Not run yet",
    resultsWords(exploration.results),
    owner,
    dateOf(exploration.recorded),
  ].filter(Boolean);
  return (
    <li className="py-3">
      <Link
        to="/topics/$topicId/topic-workbench/$analysisSpecId"
        params={{ topicId, analysisSpecId: exploration.id }}
        search={{ sandbox: undefined }}
        className="font-semibold underline-offset-2 hover:underline"
      >
        {exploration.name}
      </Link>
      <p className="text-sm text-muted-foreground">{meta.join(" · ")}</p>
    </li>
  );
};

const PastExplorations = ({ topicId }: { topicId: string }) => {
  const { rows, ownerName, isPending, isFetching, error, refetch } = useExplorations(topicId);
  const { dataSets } = useDataSets(topicId);
  const self = useSelf();
  const [whose, setWhose] = useState<Whose>("yours");
  const shown = rows && forWhose(rows, whose, self.data?.id);

  return (
    <section aria-labelledby="past-explorations" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="past-explorations" className="text-lg font-bold">
          Past explorations
        </h2>
        <Choice look="segments" label="Show" name="whose" value={whose} onChange={setWhose} options={VIEWS} />
      </div>
      <LoadingState label="Loading the explorations" count={2} loading={isPending || self.isPending || isFetching || self.isFetching}>
        {!(isPending || self.isPending) &&
          (error ? (
            <ErrorState onRetry={isRefusal(error) ? undefined : refetch}>
              {refusal(error, {
                unavailable: "Explorations are not available yet.",
                notMember: "Only this topic's members can see its explorations.",
                fallback: "The explorations could not be loaded.",
              })}
            </ErrorState>
          ) : shown && shown.length > 0 ? (
            <ul className="divide-y">
              {shown.map((exploration) => (
                <Row
                  key={exploration.id}
                  topicId={topicId}
                  exploration={exploration}
                  dataSet={dataSets.find((d) => d.runId === exploration.runId)?.name ?? exploration.runId}
                  owner={ownerName(exploration.ownerId)}
                />
              ))}
            </ul>
          ) : (
            <EmptyState title={whose === "yours"
                ? "You have not explored this topic yet. Start an exploration above."
                : "No one has explored this topic yet. Start an exploration above."} />
          ))}
      </LoadingState>
    </section>
  );
};

export default PastExplorations;
