import AsyncSection from "@/components/shared/AsyncSection";
import { Button, Card, EmptyState, ErrorState, LoadingState, SignedRecordMark } from "@metacensus/library-ui";
import type { Member, PropSigned, VoteSigned } from "@metacensus/library-api";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { VoteDialog } from "@/features/consensus-statements";
import { findVoteForUser } from "@/lib/entityId";
import { questionOf } from "../model";
import VoteMeters from "./VoteMeters";

type QuestionProps = {
  topicId: string;
  userId: string | undefined;
  member: boolean;
  propsQuery: UseQueryResult<PropSigned[], Error>;
  votesQuery: UseQueryResult<VoteSigned[], Error>;
  /** The topic's members, whom the split is counted out of. */
  membersQuery: UseQueryResult<Member[], Error>;
  onPropose: () => void;
};

/** The question the topic answers, how its votes split, and a member's vote on it. */
const Question = ({ topicId, userId, member, propsQuery, votesQuery, membersQuery: members, onPropose }: QuestionProps) => {
  const [voting, setVoting] = useState(false);
  return (
    <Card title="Scientific question" level={2}>
      <AsyncSection
        query={propsQuery}
        isEmpty={(props) => !questionOf(props)}
        empty={
          <EmptyState
            action={member && <Button variant="secondary" onClick={onPropose}>Propose a scientific question</Button>}
          >
            No scientific question has been set for this topic.
          </EmptyState>
        }
        loading={<LoadingState label="Loading the question" />}
        error={<ErrorState onRetry={() => void propsQuery.refetch()}>Could not load the scientific question.</ErrorState>}
      >
        {(props) => {
          const question = questionOf(props);
          return (
            question && (
              <div className="flex min-w-0 flex-col gap-4">
                <p className="text-xl font-semibold leading-snug [overflow-wrap:anywhere]">
                  {question.content.description}
                  <SignedRecordMark record={question} readAs="metacensus.v1.Prop" className="ms-1.5" />
                </p>
                <AsyncSection
                  query={votesQuery}
                  isEmpty={() => false}
                  empty={null}
                  loading={<LoadingState label="Loading the votes" lines={1} />}
                  error={<ErrorState onRetry={() => void votesQuery.refetch()}>Could not load the votes on this question.</ErrorState>}
                  className="max-w-xl"
                >
                  {(votes) => {
                    const mine = findVoteForUser(votes, userId);
                    return (
                      <div className="flex flex-col gap-3">
                        {members.data ? (
                          <VoteMeters prop={question} votes={votes} members={members.data} />
                        ) : members.isError ? (
                          <ErrorState onRetry={() => void members.refetch()}>Could not load the members the votes are counted out of.</ErrorState>
                        ) : (
                          <LoadingState label="Loading the members" lines={1} />
                        )}
                        {member && (
                          <div>
                            <Button variant="secondary" onClick={() => setVoting(true)}>
                              {mine ? "Change your vote" : "Vote"}
                            </Button>
                            <VoteDialog
                              open={voting}
                              onClose={() => setVoting(false)}
                              topicId={topicId}
                              statement={question}
                              userId={userId}
                              mine={mine}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }}
                </AsyncSection>
              </div>
            )
          );
        }}
      </AsyncSection>
    </Card>
  );
};

export default Question;
