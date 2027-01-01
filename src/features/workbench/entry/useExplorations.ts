import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUsers } from "@/features/members";
import { memberLabel } from "../memberLabel";
import { explorations } from "./model";
import { specsQuery } from "../spec/queries";
import { analysesQuery } from "./queries";

/** The topic's past explorations and who owns them. A user the read lacks
 *  shows by id. */
export function useExplorations(topicId: string) {
  const specs = useQuery(specsQuery(topicId));
  const analyses = useQuery(analysesQuery(topicId));
  const users = useUsers();
  const rows = useMemo(
    () => (specs.data && analyses.data ? explorations(specs.data, analyses.data) : undefined),
    [specs.data, analyses.data],
  );
  const failed = specs.isError ? specs : analyses.isError ? analyses : undefined;
  return {
    rows,
    ownerName: (id: string) => memberLabel(users, id).label,
    isPending: specs.isPending || analyses.isPending,
    isFetching: specs.isFetching || analyses.isFetching,
    error: failed?.error,
    refetch: () => void Promise.all([specs.refetch(), analyses.refetch()]),
  };
}
