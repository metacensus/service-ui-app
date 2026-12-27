import { isMember, memberListQuery, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/useProps";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { papersPath, paperPath, queueSearch } from "../components/PaperLink";
import { papersWaitingOn } from "../model/screening";
import { type PaperRow, papersQuery } from "./papers";
import { screeningQuery } from "./screening";

/** The papers waiting on the signed-in member's screening, the same reads as the papers list; none for a non-member. */
export function useWaitingPapers(topicId: string): { waiting: PaperRow[]; ready: boolean } {
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const votes = useQuery(topicVotesQuery(topicId));
  const members = useTopicMembers(topicId);
  const self = useSelf().data?.id;
  const ready = !!papers.data && !!screening.data && !!votes.data && !!members.data && !!self;
  const member = ready && isMember(members.data!, self!);
  return {
    waiting: member ? papersWaitingOn(papers.data!, screening.data!, votes.data!, self) : [],
    ready,
  };
}

/** The papers waiting on `userId`, read from what the cache holds now, after the votes' refetch. */
function waitingNow(queryClient: QueryClient, topicId: string, userId: string | undefined): PaperRow[] {
  const rows = queryClient.getQueryData(papersQuery(topicId).queryKey) ?? [];
  const screening = queryClient.getQueryData(screeningQuery(topicId).queryKey) ?? [];
  const votes = queryClient.getQueryData(topicVotesQuery(topicId).queryKey) ?? [];
  const members = queryClient.getQueryData(memberListQuery(topicId).queryKey) ?? [];
  if (!userId || !isMember(members, userId)) return [];
  return papersWaitingOn(rows, screening, votes, userId);
}

/** The first waiting paper but `exceptPaperId`. */
export function nextWaiting(
  queryClient: QueryClient,
  topicId: string,
  userId: string | undefined,
  exceptPaperId: string
): PaperRow | undefined {
  return waitingNow(queryClient, topicId, userId).find((row) => row.id !== exceptPaperId);
}

/**
 * After a screening in the queue: once the paper no longer waits on the member, the next waiting paper
 * opens, and the last returns to the papers list. A paper still waiting stays.
 */
export function useStepOn(topicId: string, paperId: string): () => void {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const self = useSelf().data?.id;
  return () => {
    if (waitingNow(queryClient, topicId, self).some((row) => row.id === paperId)) return;
    const next = nextWaiting(queryClient, topicId, self, paperId);
    void navigate((next ? { to: paperPath(topicId, next.id), search: queueSearch } : { to: papersPath(topicId) }) as never);
  };
}
