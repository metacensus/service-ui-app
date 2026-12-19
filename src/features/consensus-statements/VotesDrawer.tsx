import { formatDateTime } from "@/lib/date";
import { useUsers } from "@/features/members";
import { RecordMark } from "@/features/protection";
import { sameEntityId } from "@/lib/entityId";
import type { UserRecord, VoteSigned } from "@metacensus/library-api";
import { Chip, Drawer } from "@metacensus/library-ui";
import type { Prop } from "../../../types/Prop";
import { positionOf } from "./positions";
import { StatementHeatmap } from "./StatementHeatmap";
import { excerptForCitation, parseStatementCitation } from "./statementCitations";

type VoteListProps = {
  statement: string;
  votes: readonly VoteSigned[];
  users: readonly Pick<UserRecord, "id" | "name">[] | undefined;
};

export function VoteList({ statement, votes, users }: VoteListProps) {
  return (
    <ul className="grid gap-4">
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
                <RecordMark record={vote} contentType="metacensus.v1.Vote" signerId={content.userId} />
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

type VotesDrawerProps = {
  open: boolean;
  onClose: () => void;
  statement: Prop;
  votes: readonly VoteSigned[];
};

export function VotesDrawer({ open, onClose, statement, votes }: VotesDrawerProps) {
  const { data: users } = useUsers();
  return (
    <Drawer open={open} onClose={onClose} title="Votes">
      <div className="grid gap-6">
        <StatementHeatmap statement={statement.content.description} votes={votes} />
        <VoteList statement={statement.content.description} votes={votes} users={users} />
      </div>
    </Drawer>
  );
}
