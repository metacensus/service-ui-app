import { isMember, useTopicMembers } from "@/features/members";
import { paperPath, papersQuery, Screening, useTopicPapers } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { Dialog, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { Facts } from "./Facts";
import { FullText } from "./FullText";

/**
 * One paper's screening beside the list it came from: what is judged, its full text's files, and the votes. A
 * non-member reads it all and changes nothing.
 */
export function ScreeningDrawer({ topicId, paperId, onClose }: { topicId: string; paperId: string; onClose: () => void }) {
  const papers = useQuery(papersQuery(topicId));
  const { name } = useTopicPapers(topicId);
  const members = useTopicMembers(topicId);
  const self = useSelf().data?.id;
  // Unknown until both reads answer; a failed member read offers no member controls.
  const member = members.isError ? false : members.data && self ? isMember(members.data, self) : undefined;
  const row = papers.data?.find((candidate) => candidate.id === paperId);

  return (
    <Dialog side="end" open onClose={onClose} title={papers.isPending ? "Paper" : row ? name(paperId) : "Paper not found"} size="large">
      <LoadingState label="Loading the paper" loading={papers.isPending || papers.isFetching}>
        {!papers.isPending &&
          (papers.isError ? (
            <ErrorState onRetry={() => void papers.refetch()}>The paper could not be loaded.</ErrorState>
          ) : !row ? (
            <EmptyState title="Paper not found">This topic has no such paper.</EmptyState>
          ) : (
            <div className="grid gap-6">
              <div className="grid gap-3">
                <p className="font-medium">{row.publication.title}</p>
                <Facts publication={row.publication} />
              </div>
              <FullText topicId={topicId} publicationId={row.publication.id} to={paperPath(topicId, paperId)} />
              <section aria-labelledby="drawer-screening" className="grid gap-3">
                <h3 id="drawer-screening" className="text-lg font-semibold">
                  Screening
                </h3>
                {member === undefined ? (
                  <LoadingState label="Loading the paper's screening" />
                ) : (
                  <Screening topicId={topicId} paper={row} member={member} queue={false} />
                )}
              </section>
            </div>
          ))}
      </LoadingState>
    </Dialog>
  );
}
