import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { VoteDialog } from "@/features/consensus-statements";
import { RecordMark } from "@/features/protection";
import { useCanSign } from "@/hooks/useCanSign";
import { formatDate } from "@/lib/date";
import { useGetUserId } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/useProps";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  SegmentedControl,
  StatusLine,
  Textarea,
  useToast,
} from "@metacensus/library-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import type { Prop } from "../../../../types/Prop";
import { useTopicPapers } from "../data/names";
import type { PaperRow } from "../data/papers";
import { paperScreeningQuery, proposeScreening, screeningKey } from "../data/screening";
import { screeningRefusal, SCREENINGS, type ScreeningType, screeningOf, tallyLine } from "../model/screening";

/** One paper's screening: the props proposed on it, voted on and counted, and a form to propose another. */
export function Screening({ topicId, paper }: { topicId: string; paper: PaperRow }) {
  const props = useQuery(paperScreeningQuery(topicId, paper.id));
  const votes = useQuery(topicVotesQuery(topicId));
  const { userId } = useGetUserId();
  const [voting, setVoting] = useState<Prop>();
  const [proposing, setProposing] = useState(false);
  const mine = (propId: string) =>
    votes.data?.find((vote) => vote.content?.propId === propId && vote.content.userId === userId);
  const screenings = (props.data ?? [])
    .filter((prop): prop is Prop => prop.content !== undefined)
    .flatMap((prop) => {
      const screening = screeningOf(prop.content.type);
      return screening ? [{ prop, screening }] : [];
    });

  return (
    <div className="grid gap-6">
      {props.isPending ? (
        <LoadingState label="Loading the paper's screening" />
      ) : props.isError ? (
        <ErrorState onRetry={() => void props.refetch()}>
          Could not load the paper&apos;s screening: {props.error.message}
        </ErrorState>
      ) : screenings.length === 0 ? (
        <EmptyState title="Not screened yet">
          Propose that the paper passes a screening, and the topic&apos;s members vote on it.
        </EmptyState>
      ) : (
        <div className="grid gap-3">
          {screenings.map(({ prop, screening }) => {
            const vote = mine(prop.id);
            return (
              <Card
                key={prop.id}
                level={3}
                title={screening.label}
                meta={[
                  prop.recorded && `Proposed ${formatDate(prop.recorded)}`,
                  votes.data && tallyLine(votes.data, prop.id),
                  vote?.content && `Your vote: ${vote.content.position}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                actions={
                  <Button variant="secondary" onClick={() => setVoting(prop)} disabled={!userId}>
                    {vote ? "Change your vote" : "Vote"}
                  </Button>
                }
              >
                <p>
                  {prop.content.description}
                  <RecordMark record={prop} contentType="metacensus.v1.Prop" signerId={prop.authorId} />
                </p>
              </Card>
            );
          })}
        </div>
      )}
      {voting && (
        <VoteDialog
          open
          onClose={() => setVoting(undefined)}
          topicId={topicId}
          statement={voting}
          userId={userId}
          mine={mine(voting.id)}
        />
      )}
      {props.isSuccess &&
        (screenings.length === 0 || proposing ? (
          <ProposeScreening topicId={topicId} paper={paper} onProposed={() => setProposing(false)} />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setProposing(true)}>
              Propose another screening
            </Button>
          </div>
        ))}
    </div>
  );
}

function ProposeScreening({
  topicId,
  paper,
  onProposed,
}: {
  topicId: string;
  paper: PaperRow;
  onProposed: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const canSign = useCanSign();
  const { name } = useTopicPapers(topicId);
  const [type, setType] = useState<ScreeningType>(SCREENINGS[0].type);
  const [description, setDescription] = useState(SCREENINGS[0].motion(name(paper.id)));

  const propose = useMutation({
    mutationFn: () => proposeScreening(topicId, paper.id, type, description.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: screeningKey(topicId) });
      toast.show({ title: "Screening proposed", body: "It is open for votes.", tone: "done" });
      onProposed();
    },
  });

  const choose = (next: ScreeningType) => {
    const screening = screeningOf(next);
    if (!screening) return;
    setType(next);
    setDescription(screening.motion(name(paper.id)));
    propose.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (description.trim()) propose.mutate();
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <SegmentedControl
        label="Screening"
        options={SCREENINGS.map(({ type: value, label }) => ({ value, label }))}
        value={type}
        onChange={choose}
      />
      <Field
        error={description.trim() ? undefined : "Write what the members vote on."}
        description="Members vote on these words, and cite them."
      >
        <Label>Proposal</Label>
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
      </Field>
      <StatusLine state={propose.isError && !isChoice(propose.error) ? "failed" : "idle"}>
        {propose.isError && !isChoice(propose.error)
          ? saveFailure(propose.error, "the screening", { kept: "your text", detail: screeningRefusal(propose.error) })
            : "Members vote on it once it is proposed."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button type="submit" disabled={!description.trim()} {...signsProps(canSign, undefined, { busy: propose.isPending, signing: "the screening" })}>
            Propose
          </Button>
        </div>
        <SignPrompt signing="the screening" pending={propose.isPending} error={propose.error} />
      </div>
    </form>
  );
}
