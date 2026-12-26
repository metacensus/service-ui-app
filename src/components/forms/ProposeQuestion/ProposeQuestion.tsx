import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useToast } from "@/hooks/use-toast";
import { recheckSigning, useCanSign } from "@/hooks/useCanSign";
import { propsQuery } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { Prop_Type } from "@metacensus/library-api";
import { Button, Field, Label, Textarea } from "@metacensus/library-ui";
import React, { useRef, useState } from "react";
import { SubmitHandler, useForm } from "react-hook-form";

type ProposeQuestionProps = {
  topicId: string;
  setDrawerOpen: (open: boolean) => void;
};

interface FormValues {
  statement: string;
}

/** Writes the topic's question and refreshes the topic's props. */
export const createQuestion = async (topicId: string, statement: string) => {
  await apiClient.createProp({
    topicId,
    content: {
      topicId,
      type: Prop_Type.TopicQuestion,
      description: statement,
    },
  });
  await queryClient.invalidateQueries({
    queryKey: propsQuery(topicId).queryKey,
  });
};

const ProposeQuestion: React.FC<ProposeQuestionProps> = ({
  topicId,
  setDrawerOpen,
}) => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<FormValues>();
  const { toast } = useToast();
  const submitting = useRef(false);
  const [failure, setFailure] = useState<unknown>();
  const canSign = useCanSign();

  const onSubmit: SubmitHandler<FormValues> = async ({ statement }) => {
    if (submitting.current) return;
    submitting.current = true;
    setFailure(undefined);
    try {
      await createQuestion(topicId, statement);
      setDrawerOpen(false);
      reset();
    } catch (error) {
      recheckSigning(error);
      setFailure(error);
      if (!isChoice(error)) {
        toast({
          title: "Scientific question",
          description: saveFailure(error, "the question", { kept: "your text" }),
          variant: "destructive",
        });
      }
    } finally {
      submitting.current = false;
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <Field error={errors.statement?.message}>
        <Label>Scientific question</Label>
        <Textarea
          placeholder="Does … affect …?"
          {...register("statement", { required: "This field is required" })}
        />
      </Field>
      <div className={signRow}>
        <div>
          <Button
            type="submit"
            variant="primary"
            {...signsProps(canSign, undefined, { busy: isSubmitting, signing: "the question" })}
          >
            Propose question
          </Button>
        </div>
        <SignPrompt signing="the question" pending={isSubmitting} error={failure} />
      </div>
    </form>
  );
};

export default ProposeQuestion;
