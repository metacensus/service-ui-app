import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { VoteDialog } from "@/features/consensus-statements";
import { useTopicMembers } from "@/features/members";
import { useCanSign } from "@/hooks/useCanSign";
import { formatDate } from "@/lib/date";
import { useGetUserId } from "@/hooks/useGetUserId";
import { topicVotesKey, topicVotesQuery } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import { Vote_Position } from "@metacensus/library-api";
import {
  Button,
  Card,
  ChoiceCards,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  SegmentedControl,
  StatusLine,
  Textarea,
  useToast,
  SignedRecordMark,
} from "@metacensus/library-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import type { Prop } from "../../../../types/Prop";
import { useTopicPapers } from "../data/names";
import type { PaperRow } from "../data/papers";
import { paperScreeningQuery, proposeScreening, screeningKey } from "../data/screening";
import { nextScreening, screeningRefusal, SCREENINGS, type ScreeningType, screeningOf, tallyLine } from "../model/screening";

/** One paper's screening: the props proposed on it, voted on and counted, and a form to propose another. */
export function Screening({ topicId, paper }: { topicId: string; paper: PaperRow }) {
  const props = useQuery(paperScreeningQuery(topicId, paper.id));
  const votes = useQuery(topicVotesQuery(topicId));
  const { userId } = useGetUserId();
  const [voting, setVoting] = useState<Prop>();
  const [proposing, setProposing] = useState(false);
  const members = useTopicMembers(topicId);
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
                  <SignedRecordMark record={prop} readAs="metacensus.v1.Prop" className="ms-1.5" />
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
        !votes.isPending &&
        !members.isPending &&
        (screenings.length === 0 || proposing ? (
          <ProposeScreening
            topicId={topicId}
            paper={paper}
            userId={userId}
            initialType={nextScreening(props.data, votes.data ?? [], members.data ?? [])}
            onProposed={() => setProposing(false)}
          />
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

/** The positions a screening's proposer may take, as the vote on it offers them. */
const POSITIONS = [
  { value: Vote_Position.For, label: "For", description: "The paper passes this screening.", tone: "positive" },
  { value: Vote_Position.Against, label: "Against", description: "The paper does not pass this screening.", tone: "problem" },
  { value: Vote_Position.Abstain, label: "Abstain", description: "You cannot say, and your vote should not count either way.", tone: "neutral" },
] as const;

type ProposeScreeningProps = {
  topicId: string;
  paper: PaperRow;
  userId: string | undefined;
  initialType: ScreeningType;
  onProposed: () => void;
};

/** Proposing a screening casts the proposer's own vote on it; a vote that fails after the proposal is retried alone. */
function ProposeScreening({ topicId, paper, userId, initialType, onProposed }: ProposeScreeningProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const canSign = useCanSign();
  const { name } = useTopicPapers(topicId);
  const [type, setType] = useState<ScreeningType>(initialType);
  const [description, setDescription] = useState(() => screeningOf(initialType)!.motion(name(paper.id)));
  const [position, setPosition] = useState<(typeof POSITIONS)[number]["value"]>(Vote_Position.For);
  const [reason, setReason] = useState("");
  const [proposed, setProposed] = useState<string>();
  const [touched, setTouched] = useState(false);

  const propose = useMutation({
    mutationFn: async () => {
      let propId = proposed;
      if (!propId) {
        propId = (await proposeScreening(topicId, paper.id, type, description.trim())).id;
        setProposed(propId);
      }
      await apiClient.setVote({
        topicId,
        propId,
        content: { topicId, propId, userId: userId!, position, explanation: reason.trim(), citations: [] },
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: screeningKey(topicId) }),
        queryClient.invalidateQueries({ queryKey: topicVotesKey(topicId) }),
      ]);
      toast.show({ title: "Screening proposed", body: "Your vote is cast, and it is open for the others.", tone: "done" });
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

  const failed = propose.isError && !isChoice(propose.error);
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
        disabled={!!proposed}
      />
      <Field
        error={touched && !description.trim() ? "Write what the members vote on." : undefined}
        description="Members vote on these words, and cite them."
      >
        <Label>Proposal</Label>
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => setTouched(true)}
          rows={3}
          disabled={!!proposed}
        />
      </Field>
      <ChoiceCards label="Your position" options={POSITIONS} value={position} onChange={setPosition} disabled={propose.isPending} />
      <Field>
        <Label>Reason (optional)</Label>
        <Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} placeholder="Why this position?" />
      </Field>
      <StatusLine state={failed ? "failed" : "idle"}>
        {failed
          ? proposed
            ? `The screening was proposed. ${saveFailure(propose.error, "your vote", { kept: "your choice" })}`
            : saveFailure(propose.error, "the screening", { kept: "your text", detail: screeningRefusal(propose.error) })
          : proposed
            ? "The screening was proposed. Your vote is not saved yet."
            : "Proposing it casts your vote on it too."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button
            type="submit"
            disabled={!description.trim() || !userId}
            {...signsProps(canSign, undefined, {
              busy: propose.isPending,
              signing: proposed ? "your vote" : "the screening",
              asks: proposed ? undefined : ["the screening", "your vote"],
            })}
          >
            {proposed ? "Cast your vote" : "Propose and vote"}
          </Button>
        </div>
        <SignPrompt
          signing={proposed ? "your vote" : "the screening"}
          asks={proposed ? undefined : ["the screening", "your vote"]}
          pending={propose.isPending}
          error={propose.error}
        />
      </div>
    </form>
  );
}
