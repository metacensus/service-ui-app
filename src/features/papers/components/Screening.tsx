import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { VoteForm } from "@/features/vote";
import { useTopicMembers } from "@/features/members";
import { useCanSign } from "@/hooks/useCanSign";
import { formatDate } from "@/lib/date";
import { useGetUserId } from "@/hooks/useGetUserId";
import { topicVotesKey, topicVotesQuery } from "@/hooks/queries";
import { apiClient } from "@/lib/apiClient";
import { findVoteForUser } from "@/lib/entityId";
import { useRouterLink } from "@/lib/routerLink";
import { Vote_Position } from "@metacensus/library-api";
import {
  Button,
  Card,
  Choice,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  StatusLine,
  Textarea,
  useToast,
  SignedRecordMark,
} from "@metacensus/library-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import type { Prop } from "../../../../types/Prop";
import { useStepOn, useWaitingPapers } from "../data/queue";
import { useTopicPapers } from "../data/names";
import type { PaperRow } from "../data/queries";
import { papersPath } from "./PaperLink";
import { proposeScreening } from "../data/screening";
import { nextScreening, screeningRefusal, SCREENINGS, type ScreeningType, screeningOf, tallyLine } from "../model/screening";
import { paperScreeningQuery, screeningKey } from "../data/queries";

/**
 * One paper's screening: the props proposed on it, each voted on in its own card, and a form to propose
 * another. In the `queue` of papers waiting on the member, a vote or a proposal steps on to the next.
 */
export function Screening({
  topicId,
  paper,
  member,
  queue,
}: {
  topicId: string;
  paper: PaperRow;
  member: boolean;
  queue: boolean;
}) {
  const props = useQuery(paperScreeningQuery(topicId, paper.id));
  const votes = useQuery(topicVotesQuery(topicId));
  const { userId } = useGetUserId();
  const [proposing, setProposing] = useState(false);
  const [changing, setChanging] = useState<ReadonlySet<string>>(new Set());
  const members = useTopicMembers(topicId);
  const { waiting } = useWaitingPapers(topicId);
  const stepOn = useStepOn(topicId, paper.id);
  const link = useRouterLink();
  const toList = link(papersPath(topicId));
  const done = () => {
    if (queue) stepOn();
  };
  const mine = (propId: string) => findVoteForUser(votes.data?.filter((vote) => vote.content?.propId === propId), userId);
  const screenings = (props.data ?? [])
    .filter((prop): prop is Prop => prop.content !== undefined)
    .flatMap((prop) => {
      const screening = screeningOf(prop.content.type);
      return screening ? [{ prop, screening }] : [];
    });
  const setChanged = (propId: string, on: boolean) =>
    setChanging((held) => {
      const next = new Set(held);
      if (on) next.add(propId);
      else next.delete(propId);
      return next;
    });

  return (
    <div className="grid gap-6">
      {queue && member && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p role="status">
            Screening papers waiting on you: {waiting.length} left.
          </p>
          <a className="text-mc-ink-accent underline underline-offset-4 hover:no-underline" href={toList.href} {...toList.linkProps}>
            Back to the papers
          </a>
        </div>
      )}
      <LoadingState label="Loading the paper's screening" loading={props.isPending || props.isFetching}>
        {!props.isPending &&
          (props.isError ? (
            <ErrorState onRetry={() => void props.refetch()}>
              Could not load the paper&apos;s screening: {props.error.message}
            </ErrorState>
          ) : screenings.length === 0 ? (
            <EmptyState title="Not screened yet">
              {member
                ? "Propose that the paper passes a screening, and the topic's members vote on it."
                : "A member proposes that the paper passes a screening, and the topic's members vote on it."}
            </EmptyState>
          ) : (
            <div className="grid gap-3">
              {screenings.map(({ prop, screening }) => {
                const vote = mine(prop.id);
                const open = member && (!vote || changing.has(prop.id));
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
                    action={
                      <>
                        <SignedRecordMark record={prop} readAs="metacensus.v1.Prop" />
                        {member && vote && !open && (
                          <Button variant="secondary" onClick={() => setChanged(prop.id, true)}>
                            Change your vote
                          </Button>
                        )}
                      </>
                    }
                  >
                    {open ? (
                      <div role="group" aria-label={`Your vote on the ${screening.label.toLowerCase()} screening`}>
                        <VoteForm
                          topicId={topicId}
                          statement={prop}
                          userId={userId}
                          mine={vote}
                          onCast={() => {
                            setChanged(prop.id, false);
                            done();
                          }}
                          onCancel={vote ? () => setChanged(prop.id, false) : undefined}
                        />
                      </div>
                    ) : (
                      <p>{prop.content.description}</p>
                    )}
                  </Card>
                );
              })}
            </div>
          ))}
      </LoadingState>
      {member &&
        props.isSuccess &&
        !votes.isPending &&
        !members.isPending &&
        (screenings.length === 0 || proposing ? (
          <ProposeScreening
            topicId={topicId}
            paper={paper}
            userId={userId}
            initialType={nextScreening(props.data, votes.data ?? [], members.data ?? [])}
            onProposed={() => {
              setProposing(false);
              done();
            }}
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
      toast.show({ title: "Screening proposed", body: "Your vote is cast, and it is open for the others.", tone: "positive" });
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
      <Choice look="segments"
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
      <Choice look="cards" label="Your position" options={POSITIONS} value={position} onChange={setPosition} disabled={propose.isPending} />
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
