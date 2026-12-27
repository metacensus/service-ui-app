import type { Methodology, Question } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { memberName, useTopicMembers } from "@/features/members";
import { useGetUserId } from "@/hooks/useGetUserId";
import { walkQuestionQuery } from "../data/review";
import { HOLD_WORDS, useSetHold } from "../hooks/useEvidenceQuestions";
import { holdOf } from "../model/evidenceQuestion";
import { refusal } from "../model/refusal";
import { firstOpenPaper, paperCriteria } from "../model/review";
import QuestionBand from "./QuestionBand";
import { useReview, useWalk } from "./QuestionReview";

/** What a member meets before a question they do not hold: the question, its
 *  papers and holders, what the methodology asks of each paper, and Claim. */
function Cover({ topicId, question, methodology }: { topicId: string; question: Question; methodology: Methodology }) {
  const client = useQueryClient();
  const { members } = useTopicMembers(topicId);
  const people = (members ?? []).map((m) => ({ id: m.id, name: memberName(m) }));
  const setHold = useSetHold(topicId);
  const criteria = paperCriteria(methodology).length;
  const papers = question.paperIds.length;
  return (
    <article className="my-6 flex max-w-2xl flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Evidence question</p>
        <h2 className="text-lg font-bold">{question.text}</h2>
      </header>
      <QuestionBand topicId={topicId} question={question} people={people} narrow={false} hue="" />
      <p className="text-sm">
        {methodology.name} asks {criteria} {criteria === 1 ? "criterion" : "criteria"} on each of {papers}{" "}
        {papers === 1 ? "paper" : "papers"}: {criteria * papers} answers.
      </p>
      <div className="flex flex-col items-start gap-2">
        <Button
          disabled={setHold.isPending}
          onClick={() =>
            setHold.mutate(
              { questionId: question.id, held: true },
              { onSuccess: () => client.invalidateQueries({ queryKey: walkQuestionQuery(topicId, question.id).queryKey }) },
            )
          }
        >
          Claim
        </Button>
        {setHold.isError && <p role="alert">{refusal(setHold.error, HOLD_WORDS)}</p>}
        <p className="text-sm text-muted-foreground">Claim the question to answer it paper by paper.</p>
      </div>
    </article>
  );
}

/** A question's root: a member who does not hold it meets its cover, one who submitted it its end, and any other opens the walk at their first paper with a criterion open, else at the overall answer. */
export function OpenWalkPage() {
  const { topicId, questionId, choices, submitted } = useReview();
  const { userId } = useGetUserId();
  const walk = useWalk(topicId, questionId);
  if (walk.gate !== null) return walk.gate;

  const params = { topicId, questionId };
  if (submitted !== undefined)
    return <Navigate to="/topics/$topicId/topic-analysis/questions/$questionId/answer" params={params} replace />;
  if (!holdOf(walk.question, userId))
    return <Cover topicId={topicId} question={walk.question} methodology={walk.methodology} />;

  const paperId = firstOpenPaper(paperCriteria(walk.methodology), choices, walk.question.paperIds);
  return paperId === undefined ? (
    <Navigate to="/topics/$topicId/topic-analysis/questions/$questionId/answer" params={params} replace />
  ) : (
    <Navigate
      to="/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId"
      params={{ ...params, paperId }}
      replace
    />
  );
}
