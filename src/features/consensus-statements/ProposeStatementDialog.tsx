import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useToast } from "@/hooks/use-toast";
import { useCanSign } from "@/hooks/useCanSign";
import { propsQuery } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import { Prop_Type } from "@metacensus/library-api";
import { Button, Dialog, Field, Label, StatusLine, Textarea } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";

type ProposeStatementDialogProps = {
  open: boolean;
  onClose: () => void;
  topicId: string;
  topicName: string | undefined;
};

export function ProposeStatementDialog({
  open,
  onClose,
  topicId,
  topicName,
}: ProposeStatementDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    // The dialog shrinks to its content, so it sets a width its fields read at.
    <Dialog
      open={open}
      onClose={onClose}
      title={topicName ? `Propose a statement for ${topicName}` : "Propose a statement"}
      busy={busy}
      className="w-[40rem]"
    >
      {open && <ProposeForm topicId={topicId} onDone={onClose} onBusy={setBusy} />}
    </Dialog>
  );
}

type ProposeFormProps = {
  topicId: string;
  onDone: () => void;
  onBusy: (busy: boolean) => void;
};

function ProposeForm({ topicId, onDone, onBusy }: ProposeFormProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canSign = useCanSign();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ statement: string }>();

  const propose = useMutation({
    mutationFn: (description: string) =>
      apiClient.createProp({
        topicId,
        content: { topicId, type: Prop_Type.Statement, description },
      }),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: propsQuery(topicId).queryKey });
      toast({ title: "Statement proposed", description: "It is open for votes." });
      onDone();
    },
  });

  const failed = propose.isError && !isChoice(propose.error);

  return (
    <form
      className="grid gap-4"
      onSubmit={handleSubmit(({ statement }) => propose.mutate(statement))}
    >
      <Field error={errors.statement?.message}>
        <Label>Statement</Label>
        <Textarea
          {...register("statement", { required: "Write the statement to vote on." })}
          placeholder="What should the topic agree on?"
        />
      </Field>
      <StatusLine state={failed ? "failed" : "idle"}>
        {failed ? saveFailure(propose.error, "the statement", { kept: "your text" }) : "Members vote on it once it is proposed."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button
            badges={["user-signature"]}
            type="submit"
            {...signsProps(canSign, undefined, { busy: propose.isPending, signing: "the statement" })}
          >
            Propose
          </Button>
        </div>
        <SignPrompt signing="the statement" pending={propose.isPending} error={propose.error} />
      </div>
    </form>
  );
}
