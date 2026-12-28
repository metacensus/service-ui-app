import type { Question } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import type { useClaimAll } from "../hooks/useEvidenceQuestions";
import { claimable } from "../model/questionTable";

type Props = {
  /** The rows the table's search and facets pass, across every page. */
  shown: readonly Question[];
  /** The rows on a page, and the zero-based page the table shows; a view with no table has one page, so `Infinity`. */
  pageSize: number;
  page?: number;
  /** Whether the view draws or holds a filter the count answers to; the button says "that match" only then. */
  matching: boolean;
  userId: string | undefined;
  claim: ReturnType<typeof useClaimAll>;
};

const ClaimAllShown = ({ shown, pageSize, page = 0, matching, userId, claim }: Props) => {
  const ids = claimable(shown, userId).map((q) => q.id);
  if (!userId || ids.length === 0) return null;
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / pageSize) - 1));
  const onPage = claimable(shown.slice(current * pageSize, (current + 1) * pageSize), userId).length;
  const failed = ids.filter((id) => claim.data?.has(id)).length;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      <Button variant="secondary" className="h-auto max-w-full whitespace-normal text-left" disabled={claim.isPending} onClick={() => claim.mutate(ids)}>
        Claim {ids.length} {ids.length === 1 ? "question" : "questions"}
        {matching && (ids.length === 1 ? " that matches" : " that match")}
        {ids.length > onPage && ", across all pages"}
      </Button>
      <span role="status">
        {failed > 0 &&
          `${failed} ${failed === 1 ? "question" : "questions"} could not be claimed; each says why on its row.`}
      </span>
    </span>
  );
};

export default ClaimAllShown;
