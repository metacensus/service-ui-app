import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useToast } from "@/hooks/use-toast";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { taggedName } from "@/lib/accountTag";
import type { UserRecord } from "@metacensus/library-api";
import { Button, Dialog, Field, Label, Select, StatusLine, Textarea } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { proposeAdmissionMutation, proposeAndVoteMutation, type NewAdmission } from "./admissions";

export const optionLabel = (user: UserRecord) => taggedName(user.name, user.id);

type ProposeAdmissionDialogProps = {
  open: boolean;
  onClose: () => void;
  topicId: string;
  candidates: UserRecord[];
};

export function ProposeAdmissionDialog({ open, onClose, ...form }: ProposeAdmissionDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    // The dialog shrinks to its content, so it sets a width its fields read at.
    <Dialog open={open} onClose={onClose} title="Propose an admission" busy={busy} className="w-[40rem]">
      {open && <ProposeForm {...form} onDone={onClose} onBusy={setBusy} />}
    </Dialog>
  );
}

type ProposeFormProps = Omit<ProposeAdmissionDialogProps, "open" | "onClose"> & {
  onDone: () => void;
  onBusy: (busy: boolean) => void;
};

function ProposeForm({ topicId, candidates, onDone, onBusy }: ProposeFormProps) {
  const { toast } = useToast();
  const canSign = useCanSign();
  const self = useSelf().data?.id;
  const queryClient = useQueryClient();
  // Set once the proposal exists, so a vote that failed after it is retried without proposing again.
  const [proposedId, setProposedId] = useState<string>();
  const {
    register,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<NewAdmission>({ defaultValues: { userId: "", description: "" } });

  const propose = useMutation({
    ...proposeAdmissionMutation(useQueryClient(), topicId),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
  });
  const proposeAndVote = useMutation({
    ...proposeAndVoteMutation(queryClient, topicId, self ?? ""),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: () => {
      toast({ title: "Admission proposed", description: "You voted For." });
      onDone();
    },
  });
  const pending = propose.isPending || proposeAndVote.isPending;
  const voteFailed = proposeAndVote.isError && !isChoice(proposeAndVote.error);
  const voteOnly = proposedId !== undefined;
  const submitBoth = async () => {
    if (!self || !(await trigger())) return;
    proposeAndVote.mutate({
      admission: getValues(),
      proposedId,
      onProposed: setProposedId,
    });
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={handleSubmit((admission) =>
        propose.mutate(admission, {
          onSuccess: () => {
            toast({ title: "Admission proposed" });
            onDone();
          },
        }),
      )}
    >
      <Field error={errors.userId?.message}>
        <Label>Person</Label>
        <Select {...register("userId", { required: "Choose who to admit." })}>
          <option value="">Choose a person</option>
          {candidates.map((user) => (
            <option key={user.id} value={user.id}>
              {optionLabel(user)}
            </option>
          ))}
        </Select>
      </Field>
      <Field error={errors.description?.message}>
        <Label>Why admit them</Label>
        <Textarea
          rows={3}
          {...register("description", {
            required: "Say why they should join.",
          })}
          placeholder="What they bring to the review"
        />
      </Field>
      <StatusLine state={(propose.isError && !isChoice(propose.error)) || voteFailed ? "failed" : "idle"}>
        {propose.isError && !isChoice(propose.error)
          ? saveFailure(propose.error, "the admission", { kept: "your text" })
          : voteFailed
            ? voteOnly
              ? `The admission is proposed. ${saveFailure(proposeAndVote.error, "your vote")}`
              : saveFailure(proposeAndVote.error, "the admission", {
                  kept: "your text",
                })
            : voteOnly
              ? "The admission is proposed. Vote For to finish."
              : "Members vote on it once it is proposed, and a passed vote admits them."}
      </StatusLine>
      <div className={signRow}>
        <div className="flex flex-wrap gap-2">
          {!voteOnly && (
            <Button
              type="submit"
              variant="secondary"
              {...signsProps(canSign, undefined, {
                busy: pending,
                signing: "the admission",
                asks: ["the admission"],
              })}
            >
              Propose admission
            </Button>
          )}
          <Button
            type="button"
            {...signsProps(canSign, () => void submitBoth(), {
              busy: pending,
              signing: voteOnly ? "your vote" : "the admission",
              asks: voteOnly ? undefined : ["the admission", "your vote"],
            })}
          >
            {voteOnly ? "Vote For again" : "Propose and vote for"}
          </Button>
        </div>
        <SignPrompt
          signing={voteOnly ? "your vote" : "the admission"}
          asks={voteOnly ? undefined : propose.isPending ? ["the admission"] : ["the admission", "your vote"]}
          pending={pending}
          error={propose.error ?? proposeAndVote.error}
        />
      </div>
    </form>
  );
}
