import type { Methodology, Question } from "@metacensus/library-api";
import { Link } from "@tanstack/react-router";
import { isMember, memberName, useTopicMembers } from "@/features/members";
import { useGetUserId } from "@/hooks/useGetUserId";
import { useEvidenceQuestions } from "../hooks/useEvidenceQuestions";
import { heldBy, holdsOf } from "../model/evidenceQuestion";
import { RestingGrades } from "./GuidelineStatements";

/** What follows a submit: the next question in the member's queue, and where
 *  the other holders stand, their grades once every one has submitted and the
 *  way on to a guideline statement from the question. */
export function SubmittedEnd({
  topicId,
  question,
  methodology,
}: {
  topicId: string;
  question: Pick<Question, "id">;
  methodology: Methodology;
}) {
  const { userId } = useGetUserId();
  const questions = useEvidenceQuestions(topicId);
  const { members } = useTopicMembers(topicId);
  const people = (members ?? []).map((m) => ({ id: m.id, name: memberName(m) }));
  const member = !!members && !!userId && isMember(members, userId);
  const live = questions.data?.find((q) => q.id === question.id);
  const next = heldBy(questions.data ?? [], userId).open.find((q) => q.id !== question.id);
  const waiting = live ? holdsOf(live).filter((hold) => !hold.submitted).length : undefined;

  return (
    <section aria-labelledby="submitted-end" className="flex max-w-2xl flex-col gap-3">
      <h3 id="submitted-end" className="font-bold">
        What comes next
      </h3>
      {questions.isSuccess && (
        <p>
          {next ? (
            <>
              Next in your queue:{" "}
              <Link to="/topics/$topicId/topic-analysis/questions/$questionId" params={{ topicId, questionId: next.id }}>
                {next.text}
              </Link>
            </>
          ) : (
            "Your queue is clear."
          )}
        </p>
      )}
      {waiting === undefined ? null : waiting > 0 ? (
        <p>{`Waiting on ${waiting} ${waiting === 1 ? "holder" : "holders"}.`}</p>
      ) : (
        <>
          <RestingGrades topicId={topicId} questionId={question.id} people={people} methodology={methodology} />
          {member && (
            <p>
              <Link
                to="/topics/$topicId/topic-analysis"
                params={{ topicId }}
                search={{ propose: question.id }}
                hash="propose-guideline"
              >
                Propose a guideline statement from this question
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}
