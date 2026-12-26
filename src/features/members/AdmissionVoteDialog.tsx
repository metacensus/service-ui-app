import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useToast } from "@/hooks/use-toast";
import { useCanSign } from "@/hooks/useCanSign";
import { topicVotesKey } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import { countryName } from "@/lib/countries";
import { formatDate } from "@/lib/date";
import { Vote_Position, type Member, type UserRecord, type VoteSigned } from "@metacensus/library-api";
import { Button, Choice, Dialog, DescriptionList, Field, Label, StatusLine, Textarea } from "@metacensus/library-ui";
import { tally } from "../topic-dashboard/model/tally";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { noteOf, type Admission } from "./admissions";

type Position = Exclude<Vote_Position, Vote_Position.Unspecified>;

const POSITIONS = [
  { value: Vote_Position.For, label: "Admit", description: "They should join the topic.", tone: "positive" },
  { value: Vote_Position.Against, label: "Do not admit", description: "They should not join it.", tone: "problem" },
  {
    value: Vote_Position.Abstain,
    label: "Abstain",
    description: "You cannot say, and your vote should not count either way.",
    tone: "neutral",
  },
] as const;

export const positionLabel = (position: Vote_Position | undefined) =>
  POSITIONS.find((choice) => choice.value === position)?.label;

type AdmissionVoteDialogProps = {
  open: boolean;
  onClose: () => void;
  topicId: string;
  admission: Admission;
  name: string;
  self: string;
  mine: VoteSigned | undefined;
  /** The candidate's record, while it loads or if its read failed `undefined`. */
  user: UserRecord | undefined;
  /** The proposer's name. */
  proposer: string;
  votes: readonly VoteSigned[];
  members: readonly Member[];
};

/** A vote on an admission: a second vote replaces the first, so the submit is the confirmation. */
export function AdmissionVoteDialog({ open, onClose, name, ...form }: AdmissionVoteDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    // The dialog shrinks to its content, so it sets a width its fields read at.
    <Dialog open={open} onClose={onClose} title={`Vote on admitting ${name}`} busy={busy} className="w-[40rem]">
      {open && <VoteForm {...form} name={name} onDone={onClose} onBusy={setBusy} />}
    </Dialog>
  );
}

type VoteFormProps = Omit<AdmissionVoteDialogProps, "open" | "onClose"> & {
  onDone: () => void;
  onBusy: (busy: boolean) => void;
};

function VoteForm({ topicId, admission, self, mine, user, proposer, votes, members, name, onDone, onBusy }: VoteFormProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canSign = useCanSign();
  const [position, setPosition] = useState<Position | null>(
    mine?.content && mine.content.position !== Vote_Position.Unspecified ? mine.content.position : null
  );
  const [explanation, setExplanation] = useState(mine?.content?.explanation ?? "");

  const cast = useMutation({
    mutationFn: (chosen: Position) =>
      apiClient.setVote({
        topicId,
        propId: admission.id,
        content: { topicId, propId: admission.id, userId: self, position: chosen, explanation, citations: [] },
      }),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: async (_, chosen) => {
      await queryClient.invalidateQueries({ queryKey: topicVotesKey(topicId) });
      toast({ title: "Vote recorded", description: `You voted ${positionLabel(chosen)}.` });
      onDone();
    },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (position) cast.mutate(position);
      }}
    >
      <WhoIsAsking admission={admission} name={name} user={user} proposer={proposer} votes={votes} members={members} />
      <Choice look="cards"
        label="Your position"
        options={POSITIONS}
        value={position}
        onChange={setPosition}
        disabled={cast.isPending}
      />
      <Field>
        <Label>Explanation</Label>
        <Textarea
          value={explanation}
          onChange={(event) => setExplanation(event.target.value)}
          placeholder="Why this position?"
        />
      </Field>
      <StatusLine state={cast.isError && !isChoice(cast.error) ? "failed" : "idle"}>
        {cast.isError && !isChoice(cast.error)
          ? saveFailure(cast.error, "your vote", { kept: "your choice" })
          : mine?.content
              ? `You voted ${positionLabel(mine.content.position)}. A new vote replaces it.`
              : "You have not voted."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button type="submit" disabled={!position} {...signsProps(canSign, undefined, { busy: cast.isPending, signing: "the vote" })}>
            Cast vote
          </Button>
        </div>
        <SignPrompt
          signing="the vote"
          pending={cast.isPending}
          error={cast.error}
          choice="Not signed. Nothing was saved, and your choice is kept."
        />
      </div>
    </form>
  );
}

/** Who is asking, what they wrote, who proposed them, how the vote stands and the rule that decides it. */
export function WhoIsAsking({
  admission,
  name,
  user,
  proposer,
  votes,
  members,
}: Pick<AdmissionVoteDialogProps, "admission" | "name" | "user" | "proposer" | "votes" | "members">) {
  const note = noteOf(admission, name);
  const own = admission.authorId === admission.content.target.userId;
  const counts = tally(admission, votes, members);
  return (
    <div className="grid gap-3">
      <DescriptionList
        items={[
          { label: "Person", value: name },
          { label: "Country", value: user ? (user.country ? countryName(user.country) : "Not given") : "Not available" },
          { label: "Account created", value: user?.recorded ? formatDate(user.recorded) : "Not available" },
          { label: "Proposed by", value: own ? "Themself" : proposer },
          { label: "Proposed", value: admission.recorded ? formatDate(admission.recorded) : "Not recorded" },
        ]}
      />
      <figure className="grid gap-1">
        <figcaption className="text-sm font-semibold">{own ? "Their note" : "Why they were proposed"}</figcaption>
        {own && !note ? (
          <p className="text-mc-ink-secondary">No note.</p>
        ) : (
          <blockquote className="border-s-4 border-mc-ink-secondary ps-4 italic">{note ?? admission.content.description}</blockquote>
        )}
      </figure>
      <p>
        {counts.for} admit, {counts.against} do not admit, {counts.abstain} abstain.
      </p>
      <p className="text-sm text-mc-ink-secondary">
        It passes when more than half of the members counted vote Admit; an abstention counts as counted. A passed vote admits them.
      </p>
    </div>
  );
}
