import { isMember, useTopicMembers } from "@/features/members";
import { memberListQuery } from "@/features/members/queries";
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

/** The first waiting paper but `exceptPaperId`, read from what the cache holds now, after the votes' refetch. */
export function nextWaiting(
  queryClient: QueryClient,
  topicId: string,
  userId: string | undefined,
  exceptPaperId: string
): PaperRow | undefined {
  const rows = queryClient.getQueryData(papersQuery(topicId).queryKey) ?? [];
  const screening = queryClient.getQueryData(screeningQuery(topicId).queryKey) ?? [];
  const votes = queryClient.getQueryData(topicVotesQuery(topicId).queryKey) ?? [];
  const members = queryClient.getQueryData(memberListQuery(topicId).queryKey) ?? [];
  if (!userId || !isMember(members, userId)) return undefined;
  return papersWaitingOn(rows, screening, votes, userId).find((row) => row.id !== exceptPaperId);
}

/** After a screening in the queue: the next waiting paper opens, and the last returns to the papers list. */
export function useStepOn(topicId: string, paperId: string): () => void {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const self = useSelf().data?.id;
  return () => {
    const next = nextWaiting(queryClient, topicId, self, paperId);
    void navigate((next ? { to: paperPath(topicId, next.id), search: queueSearch } : { to: papersPath(topicId) }) as never);
  };
}
