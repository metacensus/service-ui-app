import type { Member, Methodology, MethodologyOption, Question, VoteSigned } from "@metacensus/library-api";
import {
  Button,
  Card,
  Checkbox,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Label,
  LoadingState,
  Select,
  StatusLine,
  Textarea,
  SignedRecordMark,
} from "@metacensus/library-ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { VoteDialog } from "@/features/consensus-statements";
import { memberListQuery } from "@/features/members/queries";
import { VoteMeters } from "@/features/topic-dashboard";
import { useToast } from "@/hooks/use-toast";
import { useCanSign } from "@/hooks/useCanSign";
import { useTopicVotes } from "@/hooks/useProps";
import { formatDate } from "@/lib/date";
import { findVoteForUser } from "@/lib/entityId";
import { methodologyQuery, questionGradesQuery } from "../data/review";
import { proposeError, useGuidelines, useProposeGuideline } from "../hooks/useGuidelines";
import {
  answeredQuestions,
  blankGuideline,
  guidelineErrors,
  labelOf,
  needsGuidelineReason,
  scalesOf,
  noScales,
  type GuidelineDraft,
} from "../model/guideline";
import { isRefusal, refusal } from "../model/refusal";
import { gradeOptions } from "../model/review";
import { personName, type Person } from "./shared";
import type { Prop } from "../../../../types/Prop";

type Props = {
  topicId: string;
  questions: readonly Question[];
  people: readonly Person[];
  userId: string | undefined;
  member: boolean;
};

const GuidelineStatements = ({ topicId, questions, people, userId, member }: Props) => {
  const guidelines = useGuidelines(topicId);
  const votes = useTopicVotes(topicId);
  const members = useQuery(memberListQuery(topicId));
  const methodologyIds = [...new Set(questions.map((q) => q.methodologyId))];
  const methodologies = useQueries({ queries: methodologyIds.map(methodologyQuery) });
  const methodologyOf = (id: string) => methodologies[methodologyIds.indexOf(id)]?.data;

  return (
    <div className="mt-2 flex flex-col gap-4">
      {guidelines.isPending ? (
        <LoadingState label="Loading the guideline statements" lines={2} />
      ) : guidelines.isError ? (
        <ErrorState onRetry={() => void guidelines.refetch()}>The guideline statements could not be loaded.</ErrorState>
      ) : guidelines.data.length === 0 ? (
        <EmptyState>No guideline statements yet.</EmptyState>
      ) : (
        guidelines.data.map((statement) => (
          <GuidelineCard
            key={statement.id}
            topicId={topicId}
            statement={statement}
            questions={questions}
            people={people}
            methodologyOf={methodologyOf}
            votes={votes.data?.filter((vote) => vote.content?.propId === statement.id)}
            members={members.data}
            votesFailed={votes.isError}
            membersFailed={members.isError}
            onRetryMembers={() => void members.refetch()}
            userId={userId}
            member={member}
          />
        ))
      )}
      {member && <ProposeGuideline topicId={topicId} questions={answeredQuestions(questions)} />}
    </div>
  );
};

type CardProps = {
  topicId: string;
  statement: Prop;
  questions: readonly Question[];
  people: readonly Person[];
  methodologyOf: (methodologyId: string) => Methodology | undefined;
  votes: readonly VoteSigned[] | undefined;
  /** The topic's members, whom the split is counted out of. */
  members: readonly Member[] | undefined;
  votesFailed: boolean;
  membersFailed: boolean;
  onRetryMembers: () => void;
  userId: string | undefined;
  member: boolean;
};

const GuidelineCard = ({ topicId, statement, questions, people, methodologyOf, votes, members, votesFailed, membersFailed, onRetryMembers, userId, member }: CardProps) => {
  const [voting, setVoting] = useState(false);
  const guideline = statement.content.guideline ?? blankGuideline;
  const rests = guideline.evidence.map(({ questionId: id }) => ({ id, question: questions.find((q) => q.id === id) }));
  const methodology = rests[0]?.question && methodologyOf(rests[0].question.methodologyId);
  const { levels, strengths } = methodology ? scalesOf(methodology) : noScales;
  const mine = findVoteForUser(votes, userId);

  return (
    <>
      <Card
        level={3}
        title={
          <>
            {statement.content.description}
            <SignedRecordMark record={statement} readAs="metacensus.v1.Prop" className="ms-1.5" />
          </>
        }
        meta={statement.recorded && `Proposed ${formatDate(statement.recorded)}`}
        tags={
          <>
            <Chip family="grey">Level: {labelOf(levels, guideline.level)}</Chip>
            {guideline.strength && <Chip family="grey">Strength: {labelOf(strengths, guideline.strength)}</Chip>}
          </>
        }
        actions={
          member && (
            <Button variant="secondary" disabled={!userId} onClick={() => setVoting(true)}>
              {mine ? "Change your vote" : "Vote"}
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-3">
          {guideline.publishedLevel && (
            <p className="text-sm">
              The published guideline gives {labelOf(levels, guideline.publishedLevel)}
              {guideline.reason && `: ${guideline.reason}`}
            </p>
          )}
          <div className="text-sm">
            <p className="font-bold">Rests on</p>
            <ul className="flex list-disc flex-col gap-2 pl-5">
              {rests.map(({ id, question }) => (
                <li key={id}>
                  {question?.text ?? id}
                  <RestingGrades
                    topicId={topicId}
                    questionId={id}
                    people={people}
                    methodology={question && methodologyOf(question.methodologyId)}
                  />
                </li>
              ))}
            </ul>
          </div>
          {votes && members ? (
            <VoteMeters prop={statement} votes={votes} members={members} />
          ) : membersFailed ? (
            <ErrorState onRetry={onRetryMembers}>Could not load the members the votes are counted out of.</ErrorState>
          ) : votesFailed ? (
            <p className="text-sm">The votes could not be loaded.</p>
          ) : (
            <LoadingState label="Loading the tally" lines={1} />
          )}
        </div>
      </Card>
      {member && (
        <VoteDialog
          open={voting}
          onClose={() => setVoting(false)}
          topicId={topicId}
          statement={statement}
          userId={userId}
          mine={mine}
        />
      )}
    </>
  );
};

type RestingGradesProps = {
  topicId: string;
  questionId: string;
  people: readonly Person[];
  methodology: Methodology | undefined;
};

const RestingGrades = ({ topicId, questionId, people, methodology }: RestingGradesProps) => {
  const grades = useQuery(questionGradesQuery(topicId, questionId));
  const options = methodology ? gradeOptions(methodology) : [];
  if (grades.isPending) return <LoadingState label="Loading the members' grades" lines={1} />;
  if (grades.isError)
    return (
      <ErrorState onRetry={isRefusal(grades.error) ? undefined : () => void grades.refetch()}>
        {refusal(grades.error, {
          unavailable: "Members' grades are not available yet.",
          fallback: "The members' grades could not be loaded.",
          notMember: "Only this topic's members can see its grades.",
        })}
      </ErrorState>
    );
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {grades.data.map((grade) => (
        <li key={grade.userId}>
          {personName(people, grade.userId)}: {labelOf(options, grade.grade)}
          {grade.reason && <span className="text-muted-foreground"> — {grade.reason}</span>}
        </li>
      ))}
    </ul>
  );
};

type ProposeProps = {
  topicId: string;
  questions: readonly Question[];
};

const ProposeGuideline = ({ topicId, questions }: ProposeProps) => {
  const { toast } = useToast();
  const canSign = useCanSign();
  const [draft, setDraft] = useState<GuidelineDraft>(blankGuideline);
  const [checked, setChecked] = useState(false);
  const propose = useProposeGuideline(topicId, () => {
    setDraft(blankGuideline);
    setChecked(false);
    toast({ title: "Guideline statement proposed", description: "It is open for votes." });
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
      <EmptyState>
        A guideline statement rests on fully answered questions. Once every holder of a question submits, one can be
        proposed here.
      </EmptyState>
    );
  }

  return (
    <form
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
            : "Members vote on it once it is proposed."}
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
