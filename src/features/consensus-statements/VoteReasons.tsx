import { useUsers } from "@/features/members";
import { formatDateTime } from "@/lib/date";
import { sameEntityId } from "@/lib/entityId";
import type { VoteSigned } from "@metacensus/library-api";
import { Chip, SignedRecordMark } from "@metacensus/library-ui";
import { positionOf } from "./positions";
import { excerptForCitation, parseStatementCitation } from "./statementCitations";

type VoteReasonsProps = {
  statement: string;
  votes: readonly VoteSigned[];
};

/** Each voter's position and reasons, with the words they cite. */
export function VoteReasons({ statement, votes }: VoteReasonsProps) {
  const { data: users } = useUsers();
  if (votes.length === 0) return <p className="text-sm">No one has voted yet.</p>;
  return (
    <ul className="grid gap-4 [overflow-wrap:anywhere]">
      {votes.flatMap((vote) => {
        const { content } = vote;
        if (!content) return [];
        const position = positionOf(content.position);
        const name = users?.find((user) => sameEntityId(user.id, content.userId))?.name;
        const excerpt = excerptForCitation({
          statement,
          citation: parseStatementCitation(content.citations[0]),
        });
        return (
          <li key={content.userId} className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">
                {name ?? "A member"}
                <SignedRecordMark record={vote} readAs="metacensus.v1.Vote" className="ms-1.5" />
              </span>
              {position && <Chip family={position.chip}>{position.label}</Chip>}
            </div>
            {content.explanation && <p>{content.explanation}</p>}
            {excerpt && <q className="text-sm italic">{excerpt}</q>}
            {vote.recorded && (
              <span className="text-xs text-mc-ink-secondary">
                {formatDateTime(vote.recorded)}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
