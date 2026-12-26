import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { Button, Dialog, Field, Input, Label, Notice, Textarea } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createTopicMutation, type NewTopic, topicAsks } from "../data/createTopic";

const REQUIRED = "This field is required";
const EMPTY: NewTopic = { name: "", description: "", question: "" };

export function CreateTopicDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NewTopic>({ defaultValues: EMPTY });
  const [created, setCreated] = useState<string>();
  const canSign = useCanSign();
  const navigate = useNavigate();

  const create = useMutation(
    createTopicMutation(useQueryClient(), setCreated, (topicId) => {
      close();
      void navigate({ to: "/topics/$topicId/topic-dashboard", params: { topicId } });
    })
  );

  function close() {
    reset(EMPTY);
    setCreated(undefined);
    create.reset();
    onClose();
  }

  const asks = topicAsks(created);

  return (
    // The dialog shrinks to its content, so it sets a width its fields read at.
    <Dialog className="w-[min(40rem,calc(100vw-2rem))]" open={open} onClose={close} busy={create.isPending} title="Create a topic">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit((topic) => create.mutate({ ...topic, topicId: created }))}
      >
        <Field error={errors.name?.message}>
          <Label>Name</Label>
          <Input autoComplete="off" readOnly={!!created} {...register("name", { required: REQUIRED })} />
        </Field>
        <Field error={errors.description?.message}>
          <Label>Description</Label>
          <Textarea rows={4} readOnly={!!created} {...register("description", { required: REQUIRED })} />
        </Field>
        <Field error={errors.question?.message}>
          <Label>Scientific question</Label>
          <Textarea rows={3} {...register("question", { required: REQUIRED })} />
        </Field>
        {create.error && !isChoice(create.error) && (
          <Notice tone="problem" role="alert">
            {created
              ? `The topic was created. Its question was not saved, and your text is kept. Proposing it asks for your passkey once.`
              : saveFailure(create.error, "the topic", { kept: "your text" })}
          </Notice>
        )}
        <div className={signRow}>
          <div>
            <Button
              type="submit"
              {...signsProps(canSign, undefined, {
                busy: create.isPending,
                asks,
                signing: created ? "its question" : "the topic and its question",
              })}
            >
              {created ? "Propose question" : "Create topic"}
            </Button>
          </div>
          <SignPrompt
            signing={created ? "its question" : "the topic"}
            pending={create.isPending}
            error={create.error}
            asks={asks}
            choice={
              created
                ? "Not signed. The topic was created. Its question was not saved, and your text is kept. Proposing it asks for your passkey once."
                : "Not signed. Nothing was saved, and your text is kept."
            }
          />
        </div>
      </form>
    </Dialog>
  );
}
