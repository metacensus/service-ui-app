import type { Question } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import type { useClaimAll } from "../hooks/useEvidenceQuestions";
import { claimable } from "../model/questionTable";

type Props = { shown: readonly Question[]; userId: string | undefined; claim: ReturnType<typeof useClaimAll> };

/** Claims, or joins, every shown question the member does not hold, on every page. */
const ClaimAllShown = ({ shown, userId, claim }: Props) => {
  const ids = claimable(shown, userId).map((q) => q.id);
  if (!userId || ids.length === 0) return null;
  const failed = claim.data?.size ?? 0;
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="secondary" disabled={claim.isPending} onClick={() => claim.mutate(ids)}>
        Claim all shown · {ids.length}
      </Button>
      {failed > 0 && (
        <span role="status">
          {failed} {failed === 1 ? "question" : "questions"} could not be claimed; each says why on its row.
        </span>
      )}
    </span>
  );
};

export default ClaimAllShown;
