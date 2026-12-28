import { ErrorState, LoadingState, Notice, StatusLine } from "@metacensus/library-ui";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactElement, type ReactNode } from "react";
import { SAVE_WORDS, saveKey, useSave, type Save } from "../data/review";
import { answersQuery, gradesQuery, methodologyQuery, walkQuestionQuery } from "../queries";
import { isUnserved } from "@/lib/apiClient";
import { useGetUserId } from "@/hooks/useGetUserId";
import { refusal } from "../model/refusal";
import type { Answer, Grade, Methodology, Question } from "@metacensus/library-api";
import {
  choicesOf,
  draftOf,
  gradeFor,
  over,
  saveState,
  settle,
  type Choices,
  type Draft,
  type GradeDraft,
  type SaveState as WalkSaveState,
} from "../model/review";

type Review = {
  topicId: string;
  questionId: string;
  choices: Choices;
  /** Changes an answer in the walk; with `save`, saves it too. */
  setChoice: (paperId: string, criterionId: string, change: Partial<Draft>, save?: boolean) => void;
  grade: GradeDraft;
  /** Changes the grade in the walk; with `save`, saves it too. */
  setGrade: (grade: GradeDraft, save?: boolean) => void;
  submit: () => void;
  /** When the caller submitted their review; once set, nothing in it changes. */
  submitted?: string;
  saving: SaveState;
};

export type SaveState = { state: WalkSaveState; error: unknown };

const ReviewContext = createContext<Review | null>(null);

export const useReview = (): Review => {
  const review = useContext(ReviewContext);
  if (!review) throw new Error("useReview is called outside a QuestionReview");
  return review;
};

const ReviewNotAvailable = () => <ErrorState>Reviews are not available yet.</ErrorState>;

/** A walk's question and its methodology once both are read; until then, the
 *  gate a step shows in their place. */
export function useWalk(
  topicId: string,
  questionId: string,
): { gate: ReactElement } | { gate: null; question: Question; methodology: Methodology } {
  const question = useQuery(walkQuestionQuery(topicId, questionId));
  const methodologyId = question.data?.methodologyId;
  const methodology = useQuery({
    ...methodologyQuery(methodologyId ?? ""),
    enabled: methodologyId !== undefined,
  });
  if (isUnserved(question.error) || isUnserved(methodology.error)) return { gate: <ReviewNotAvailable /> };
  if (question.isError || methodology.isError)
    return { gate: <ErrorState>The question could not be loaded.</ErrorState> };
  if (!question.data || !methodology.data) return { gate: <LoadingState label="Loading the question" /> };
  return { gate: null, question: question.data, methodology: methodology.data };
}

/** Holds the member's answers to one question across its papers and its
 *  overall step, from their own stored answers and grade. */
export function QuestionReview({
  topicId,
  questionId,
  children,
}: {
  topicId: string;
  questionId: string;
  children: ReactNode;
}) {
  const { userId } = useGetUserId();
  const enabled = userId !== undefined;
  const answers = useQuery({ ...answersQuery(topicId, questionId, userId ?? ""), enabled });
  const grades = useQuery({ ...gradesQuery(topicId, questionId, userId ?? ""), enabled });
  const retry = () => {
    void answers.refetch();
    void grades.refetch();
  };

  // Only the first load gates the walk: once Held is mounted, a failed
  // refetch must not unmount it and drop the changes it holds.
  if (answers.data === undefined || grades.data === undefined || userId === undefined) {
    if (isUnserved(answers.error) || isUnserved(grades.error)) return <ReviewNotAvailable />;
    if (!answers.isError && !grades.isError) return <LoadingState label="Loading your answers" count={2} />;
    return <ErrorState onRetry={retry}>Your answers could not be loaded.</ErrorState>;
  }

  return (
    <Held
      topicId={topicId}
      questionId={questionId}
      userId={userId}
      answers={answers.data}
      grade={gradeFor(grades.data, userId)}
    >
      {children}
    </Held>
  );
}

const sameGrade = (a: GradeDraft, b: GradeDraft) => a.grade === b.grade && a.reason === b.reason;

/** The walk's state: what the server holds, with the caller's changes over it
 *  until each save settles. A refused save leaves the server's answer showing
 *  and names the refusal until that answer saves. */
export function Held({
  topicId,
  questionId,
  userId,
  answers,
  grade: stored,
  children,
}: {
  topicId: string;
  questionId: string;
  userId: string;
  answers: readonly Answer[];
  grade: Grade | null;
  children: ReactNode;
}) {
  const [changes, setChanges] = useState<Choices>({});
  const [gradeChange, setGradeChange] = useState<GradeDraft | null>(null);
  const [failure, setFailure] = useState<{ of: string; error: unknown } | null>(null);
  const pending = useIsMutating({ mutationKey: saveKey(topicId, questionId) });
  const save = useSave(topicId, questionId, userId, (sent, error) => {
    const of = "answer" in sent ? `${sent.answer.paperId}/${sent.answer.criterionId}` : "grade";
    if ("answer" in sent) setChanges((current) => settle(current, sent.answer.paperId, sent.answer.criterionId, sent.answer));
    else setGradeChange((current) => (current && sameGrade(current, sent.grade) ? null : current));
    setFailure((last) => (error ? { of, error } : last?.of === of ? null : last));
  });
  const submitted = stored?.submitted;
  const choices = over(choicesOf(answers, userId), changes);
  const grade = gradeChange ?? { grade: stored?.grade ?? "", reason: stored?.reason ?? "" };
  const send = (next: Save) => {
    if (!submitted) save.mutate(next);
  };
  const review: Review = {
    topicId,
    questionId,
    choices,
    setChoice: (paperId, criterionId, change, saving) => {
      if (submitted) return;
      const draft = { ...draftOf(choices, paperId, criterionId), ...change };
      setChanges((current) => ({ ...current, [paperId]: { ...current[paperId], [criterionId]: draft } }));
      if (saving) send({ answer: { paperId, criterionId, ...draft } });
    },
    grade,
    setGrade: (next, saving) => {
      if (submitted) return;
      setGradeChange(next);
      if (saving) send({ grade: { ...next, submit: false } });
    },
    submit: () => send({ grade: { ...grade, submit: true } }),
    submitted,
    saving: {
      state: saveState({
        submitted: submitted !== undefined,
        failed: failure !== null,
        pending: pending > 0,
        saved: save.isSuccess,
      }),
      error: failure?.error,
    },
  };
  return <ReviewContext.Provider value={review}>{children}</ReviewContext.Provider>;
}

/** How the walk's last save went; `missing` names what a submission lacks. */
export function Saving({ saving, missing }: { saving?: SaveState; missing?: readonly string[] }) {
  if (!saving || saving.state === "idle") return null;
  const words = { ...SAVE_WORDS, missing };
  return (
    <StatusLine state={saving.state}>
      {saving.state === "busy" ? "Saving…" : saving.state === "done" ? "Saved." : refusal(saving.error, words)}
    </StatusLine>
  );
}

export function Submitted({ submitted }: { submitted?: string }) {
  if (!submitted) return null;
  return (
    <Notice tone="positive" title="Submitted">
      You submitted your review of this question on {new Date(submitted).toLocaleDateString()}. It no longer
      changes.
    </Notice>
  );
}
