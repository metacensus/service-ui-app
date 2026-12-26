import type { Question } from "@metacensus/library-api";
import { Button, EmptyState, Menu } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { answersQuery, methodologyQuery } from "../data/review";
import { HOLD_WORDS, useSetHold } from "../hooks/useEvidenceQuestions";
import { categoryHues } from "../model/colour";
import { heldBy, type QuestionState } from "../model/evidenceQuestion";
import { papersDone } from "../model/progress";
import { refusal } from "../model/refusal";
import { useRouterLink } from "@/lib/routerLink";
import { CategoryHue, QuestionLink, StateGlyph } from "./shared";

type Props = { topicId: string; questions: readonly Question[]; userId: string | undefined };

/** "x of y papers" from the member's stored answers; nothing until they are read. */
const Progress = ({ topicId, question, userId }: { topicId: string; question: Question; userId: string }) => {
  const answers = useQuery(answersQuery(topicId, question.id, userId));
  const methodology = useQuery(methodologyQuery(question.methodologyId));
  if (!answers.data || !methodology.data) return null;
  const done = papersDone({ paperIds: question.paperIds, methodology: methodology.data, answers: answers.data }, userId);
  return (
    <span className="shrink-0 text-sm text-muted-foreground">
      {done} of {question.paperIds.length} papers
    </span>
  );
};

const Row = ({
  topicId,
  question,
  state,
  hue,
  userId,
}: {
  topicId: string;
  question: Question;
  state: Exclude<QuestionState, "unclaimed">;
  hue: string;
  userId: string;
}) => {
  const setHold = useSetHold(topicId);
  const link = useRouterLink()(`/topics/${topicId}/topic-analysis/questions/${question.id}`);
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
      <StateGlyph state={state} />
      <CategoryHue category={question.category} hue={hue} />
      <span className="min-w-0 flex-1 basis-40 truncate" title={question.text}>
        <QuestionLink topicId={topicId} question={question} copy="queue" />
      </span>
      <Progress topicId={topicId} question={question} userId={userId} />
      <Button size="compact" href={link.href} {...link.linkProps} aria-label={`${state === "held" ? "Continue" : "View"}: ${question.text}`}>
        {state === "held" ? "Continue" : "View"}
      </Button>
      {state === "held" && (
        <Menu
          trigger="⋯"
          label={`More for ${question.text}`}
          variant="text"
          items={[{ id: "leave", label: "Leave" }]}
          onAction={() => setHold.mutate({ questionId: question.id, held: false })}
        />
      )}
      {setHold.isError && <span role="alert">{refusal(setHold.error, HOLD_WORDS)}</span>}
    </li>
  );
};

/** The signed-in member's questions, open ones first, each with how far it has
 *  got and Continue; listed, not dealt. */
const MyQueue = ({ topicId, questions, userId }: Props) => {
  const hues = categoryHues(questions);
  const { open, answered } = heldBy(questions, userId);
  const queue = [
    ...open.map((q) => ({ q, state: "held" as const })),
    ...answered.map((q) => ({ q, state: "answered" as const })),
  ];
  if (queue.length === 0 || !userId) {
    return (
      <EmptyState title="Nothing is waiting for you.">
        Claim a question in <a href="#analysis-all">All questions</a> to answer it paper by
        paper.
      </EmptyState>
    );
  }
  return (
    <ul className="mt-2 flex flex-col">
      {queue.map(({ q, state }) => (
        <Row key={q.id} topicId={topicId} question={q} state={state} hue={hues.get(q.category)!} userId={userId} />
      ))}
    </ul>
  );
};

export default MyQueue;
