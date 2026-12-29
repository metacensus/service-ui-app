import { Provenance_Act, type Judgment, type JudgmentCreateRequest, type Value } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { useGetUserId } from "@/hooks/useGetUserId";
import { judgmentsQuery } from "./queries";
import { mutationOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";

export type JudgedState = "confirmed" | "corrected" | "rejected" | "open";

const states: Partial<Record<Provenance_Act, JudgedState>> = {
  [Provenance_Act.Confirmed]: "confirmed",
  [Provenance_Act.Corrected]: "corrected",
  [Provenance_Act.Rejected]: "rejected",
};

/** Each member's latest judgment on each item, in the order they were recorded. */
export function latestJudgments(judgments: Judgment[]): Judgment[] {
  const latest = new Map<string, Judgment>();
  for (const j of judgments) latest.set(JSON.stringify([j.itemKey, j.userId]), j);
  return judgments.filter((j) => latest.get(JSON.stringify([j.itemKey, j.userId])) === j);
}

/** An item's state by its latest judgment, the member's own with `userId`, any member's without; `open` when none. */
export function judgedState(judgments: Judgment[], itemKey: string, userId?: string): JudgedState {
  const latest = latestJudgments(judgments).filter((j) => j.itemKey === itemKey && (userId === undefined || j.userId === userId));
  const act = latest.at(-1)?.acts[0]?.act;
  return (act && states[act]) || "open";
}

/** A member's decision on one review item; a correction carries the value that replaces the item's. */
export type JudgmentDecision = { itemKey: string; note?: string } & (
  | { act: "confirmed" | "rejected" }
  | { act: "corrected"; corrected: Value }
);

const acts = { confirmed: Provenance_Act.Confirmed, corrected: Provenance_Act.Corrected, rejected: Provenance_Act.Rejected };

/** The request that records `decision` by `userId` at `now`: one act read from the item, the reason as its note. */
export function judgmentRequest(topicId: string, runId: string, userId: string, decision: JudgmentDecision, now: Date): JudgmentCreateRequest {
  return {
    topicId,
    runId,
    itemKey: decision.itemKey,
    acts: [
      {
        producer: { userId, runId: "", role: "", tool: "" },
        act: acts[decision.act],
        method: "read",
        note: decision.note ?? "",
        time: now.toISOString(),
      },
    ],
    corrected: decision.act === "corrected" ? [decision.corrected] : [],
  };
}

/** Records `userId`'s decision on a run's item, then rereads the run's judgments. */
export const createJudgmentMutation = (queryClient: QueryClient, topicId: string, runId: string, userId: string | undefined) =>
  mutationOptions({
    mutationFn: (decision: JudgmentDecision) => {
      if (!userId) throw new Error("The signed-in member is not known yet.");
      return apiClient.unsigned.createJudgment(judgmentRequest(topicId, runId, userId, decision, new Date()));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: judgmentsQuery(topicId, runId).queryKey }),
  });

/** Records the signed-in member's decision on a run's item. */
export function useCreateJudgment(topicId: string, runId: string) {
  const { userId } = useGetUserId();
  const queryClient = useQueryClient();
  return useMutation(createJudgmentMutation(queryClient, topicId, runId, userId));
}
