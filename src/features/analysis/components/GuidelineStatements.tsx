import type { MethodologyOption, Question } from "@metacensus/library-api";
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  Select,
  StatusLine,
  Textarea,
  useToast,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useRouterLink } from "@/lib/routerLink";
import { methodologyQuery } from "../queries";
import { proposeError, useGuidelines, useProposeGuideline } from "../hooks/useGuidelines";
import {
  answeredQuestions,
  blankGuideline,
  guidelineErrors,
  needsGuidelineReason,
  scalesOf,
  noScales,
  type GuidelineDraft,
} from "../model/guideline";

type Props = {
  topicId: string;
  questions: readonly Question[];
  member: boolean;
  /** The question to open the proposal on. */
  propose?: string;
};

const GuidelineStatements = ({ topicId, questions, member, propose }: Props) => {
  const guidelines = useGuidelines(topicId);
  const link = useRouterLink()(`/topics/${topicId}/topic-consensus-statements`);
  const count = guidelines.data?.length ?? 0;

  return (
    <div className="mt-2 flex flex-col gap-4">
      <LoadingState label="Loading the guideline statements" count={2} loading={guidelines.isPending || guidelines.isFetching}>
        {!guidelines.isPending &&
          (guidelines.isError ? (
            <ErrorState onRetry={() => void guidelines.refetch()}>The guideline statements could not be loaded.</ErrorState>
          ) : count === 0 ? (
            <EmptyState title="No guideline statements yet." />
          ) : (
            <p>
              <a href={link.href} {...link.linkProps} className="underline">
                {count} guideline {count === 1 ? "statement" : "statements"}, voted on Statements
              </a>
            </p>
          ))}
      </LoadingState>
      {member && <ProposeGuideline topicId={topicId} questions={answeredQuestions(questions)} chosen={propose} />}
    </div>
  );
};

type ProposeProps = {
  topicId: string;
  questions: readonly Question[];
  /** A question to start with chosen. */
  chosen?: string;
};

const ProposeGuideline = ({ topicId, questions, chosen: start }: ProposeProps) => {
  const toast = useToast();
  const canSign = useCanSign();
  const [draft, setDraft] = useState<GuidelineDraft>(() =>
    start && questions.some((q) => q.id === start) ? { ...blankGuideline, evidence: [{ questionId: start }] } : blankGuideline,
  );
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (start) form.current?.scrollIntoView({ block: "start" });
  }, [start]);
  const [checked, setChecked] = useState(false);
  const propose = useProposeGuideline(topicId, () => {
    setDraft(blankGuideline);
    setChecked(false);
    toast.show({ title: "Guideline statement proposed", body: "It is open for votes on Statements.", tone: "positive" });
  });

  const chosen = questions.filter((q) => draft.evidence.some((e) => e.questionId === q.id));
  const methodologyId = chosen[0]?.methodologyId;
  const methodology = useQuery({ ...methodologyQuery(methodologyId ?? ""), enabled: !!methodologyId });
  const scales = methodology.data ? scalesOf(methodology.data) : noScales;
  const waiting = !methodologyId
    ? "Choose the questions first"
    : methodology.isError
      ? "The scale could not be loaded"
      : "Loading the scale";
  const problems = guidelineErrors(draft, scales);
  const errors = checked ? problems : {};
  const set = (change: Partial<GuidelineDraft>) => setDraft((d) => ({ ...d, ...change }));
  const toggle = (id: string, on: boolean) => {
    const evidence = on ? [...draft.evidence, { questionId: id }] : draft.evidence.filter((e) => e.questionId !== id);
    // A level is the methodology's: choosing under another, or none, clears it.
    set(evidence.length === 0 ? { ...blankGuideline, text: draft.text } : { evidence });
  };

  if (questions.length === 0) {
    return (
      <EmptyState title="A guideline statement rests on fully answered questions.">
Once every holder of a question submits, one can be proposed here.
</EmptyState>
    );
  }

  return (
    <form
      ref={form}
      aria-labelledby="propose-guideline"
      className="grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setChecked(true);
        if (Object.keys(problems).length === 0) propose.mutate(draft);
      }}
    >
      <h3 id="propose-guideline" className="font-bold">
        Propose a guideline statement
      </h3>
      <Field error={errors.text}>
        <Label>Statement</Label>
        <Textarea value={draft.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <fieldset className="grid gap-1">
        <legend className="text-sm font-bold">Rests on</legend>
        {questions.map((q) => (
          <Checkbox
            key={q.id}
            label={q.text}
            checked={draft.evidence.some((e) => e.questionId === q.id)}
            disabled={!!methodologyId && q.methodologyId !== methodologyId}
            onChange={(e) => toggle(q.id, e.target.checked)}
          />
        ))}
        {errors.evidence && <p role="alert" className="text-sm">{errors.evidence}</p>}
      </fieldset>
      <ScaleField
        label="Level of evidence"
        none="Choose a level"
        waiting={waiting}
        options={scales.levels}
        value={draft.level}
        error={errors.level}
        onChange={(level) => set({ level })}
      />
      {scales.strengths.length > 0 && (
        <ScaleField
          label="Strength"
          none="Choose a strength"
          waiting={waiting}
          options={scales.strengths}
          value={draft.strength}
          error={errors.strength}
          onChange={(strength) => set({ strength })}
        />
      )}
      <ScaleField
        label="Published level"
        none="No published guideline"
        waiting={waiting}
        options={scales.levels}
        value={draft.publishedLevel}
        error={errors.publishedLevel}
        onChange={(publishedLevel) => set({ publishedLevel })}
      />
      {needsGuidelineReason(draft) && (
        <Field error={errors.reason}>
          <Label>Why its level differs from the published one</Label>
          <Textarea value={draft.reason} onChange={(e) => set({ reason: e.target.value })} />
        </Field>
      )}
      <StatusLine state={propose.isError && !isChoice(propose.error) ? "failed" : "idle"}>
        {propose.isError && !isChoice(propose.error)
          ? saveFailure(propose.error, "the guideline statement", { kept: "your draft", detail: proposeError(propose.error) })
            : "Members vote on it on Statements once it is proposed."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button type="submit" {...signsProps(canSign, undefined, { busy: propose.isPending, signing: "the guideline statement" })}>
            Propose
          </Button>
        </div>
        <SignPrompt signing="the guideline statement" pending={propose.isPending} error={propose.error} />
      </div>
    </form>
  );
};

type ScaleFieldProps = {
  label: string;
  none: string;
  waiting: string;
  options: readonly MethodologyOption[];
  value: string;
  error?: string;
  onChange: (value: string) => void;
};

const ScaleField = ({ label, none, waiting, options, value, error, onChange }: ScaleFieldProps) => (
  <Field error={error}>
    <Label>{label}</Label>
    <Select value={value} disabled={options.length === 0} onChange={(e) => onChange(e.target.value)}>
      <option value="">{options.length === 0 ? waiting : none}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  </Field>
);

export default GuidelineStatements;
