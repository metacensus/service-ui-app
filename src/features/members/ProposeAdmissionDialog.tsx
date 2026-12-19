import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useToast } from "@/hooks/use-toast";
import { useCanSign } from "@/hooks/useCanSign";
import type { UserRecord } from "@metacensus/library-api";
import { Button, Dialog, Field, Label, Select, StatusLine, Textarea } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { proposeAdmissionMutation, type NewAdmission } from "./admissions";

/** A person's name, with their id where it is missing or another candidate shares it. */
export const optionLabel = (user: UserRecord, candidates: readonly UserRecord[]) =>
  !user.name
    ? user.id
    : candidates.some((other) => other.id !== user.id && other.name === user.name)
      ? `${user.name} (${user.id})`
      : user.name;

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
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<NewAdmission>({ defaultValues: { userId: "", description: "" } });

  const propose = useMutation({
    ...proposeAdmissionMutation(useQueryClient(), topicId),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
  });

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
        })
      )}
    >
      <Field error={errors.userId?.message}>
        <Label>Person</Label>
        <Select {...register("userId", { required: "Choose who to admit." })}>
          <option value="">Choose a person</option>
          {candidates.map((user) => (
            <option key={user.id} value={user.id}>
              {optionLabel(user, candidates)}
            </option>
          ))}
        </Select>
      </Field>
      <Field error={errors.description?.message}>
        <Label>Why admit them</Label>
        <Textarea
          rows={3}
          {...register("description", { required: "Say why they should join." })}
          placeholder="What they bring to the review"
        />
      </Field>
      <StatusLine state={propose.isError && !isChoice(propose.error) ? "failed" : "idle"}>
        {propose.isError && !isChoice(propose.error)
          ? saveFailure(propose.error, "the admission", { kept: "your text" })
          : "Members vote on it once it is proposed, and a passed vote admits them."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button badges={["user-signature"]} type="submit" {...signsProps(canSign, undefined, { busy: propose.isPending, signing: "the admission" })}>
            Propose
          </Button>
        </div>
        <SignPrompt signing="the admission" pending={propose.isPending} error={propose.error} />
      </div>
    </form>
  );
}
