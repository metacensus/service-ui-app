import AsyncSection from "@/components/shared/AsyncSection";
import { RecordMark } from "@/features/protection";
import { useVotes } from "@/hooks/useProps";
import { useRouterLink } from "@/lib/routerLink";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { PropSigned } from "@metacensus/library-api";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Prop } from "../../../../types/Prop";
import { dashboardStatements } from "../model";
import VoteMeters from "./VoteMeters";

const Statement = ({ topicId, statement }: { topicId: string; statement: Prop }) => {
  const votesQuery = useVotes(topicId, statement.id);
  return (
    <li className="flex flex-col gap-2">
      <p className="text-sm leading-snug">
        {statement.content.description}
        <RecordMark record={statement} contentType="metacensus.v1.Prop" signerId={statement.authorId} />
      </p>
      <AsyncSection
        query={votesQuery}
        isEmpty={() => false}
        empty={null}
        loading={<LoadingState label="Loading the votes" lines={1} />}
        error={<ErrorState onRetry={() => void votesQuery.refetch()}>Could not load the votes.</ErrorState>}
      >
        {(votes) => <VoteMeters votes={votes} />}
      </AsyncSection>
    </li>
  );
};

type StatementsProps = {
  topicId: string;
  propsQuery: UseQueryResult<PropSigned[], Error>;
};

/** The first of the topic's statements, each with how its votes split. */
const Statements = ({ topicId, propsQuery }: StatementsProps) => {
  const all = useRouterLink()(`/topics/${topicId}/topic-consensus-statements`);
  return (
    <Card
      title="Consensus statements"
      level={2}
      actions={
        <Button variant="secondary" href={all.href} {...all.linkProps}>
          Go to consensus statements
        </Button>
      }
    >
      <AsyncSection
        query={propsQuery}
        isEmpty={(props) => dashboardStatements(props).length === 0}
        empty={<EmptyState>No consensus statements have been made for this topic yet.</EmptyState>}
        loading={<LoadingState label="Loading the statements" />}
        error={<ErrorState onRetry={() => void propsQuery.refetch()}>Could not load the consensus statements.</ErrorState>}
      >
        {(props) => (
          <ul className="flex flex-col gap-5">
            {dashboardStatements(props).map((statement) => (
              <Statement key={statement.id} topicId={topicId} statement={statement} />
            ))}
          </ul>
        )}
      </AsyncSection>
    </Card>
  );
};

export default Statements;
