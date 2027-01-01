import { ErrorState, Chip, LoadingState } from "@metacensus/library-ui";
import { useQueries } from "@tanstack/react-query";
import { memberName, useTopicMembers } from "@/features/members";
import { methodologyQuery } from "../queries";
import { useEvidenceQuestions } from "../hooks/useEvidenceQuestions";
import { labelOf, noGuideline, noScales, scalesOf } from "../model/guideline";
import { isRefusal, refusal } from "../model/refusal";
import { RestingGrades } from "./RestingGrades";
import type { Prop } from "../../../../types/Prop";

/** What a guideline statement adds to its card: its level of evidence and the answered questions it rests on. */
const GuidelineFacts = ({ topicId, statement }: { topicId: string; statement: Prop }) => {
  const questions = useEvidenceQuestions(topicId);
  const { members } = useTopicMembers(topicId);
  const people = (members ?? []).map((m) => ({ id: m.id, name: memberName(m) }));
  const guideline = statement.content.guideline ?? noGuideline;
  const rests = guideline.evidence.map(({ questionId: id }) => ({ id, question: questions.data?.find((q) => q.id === id) }));
  const methodologyIds = [...new Set(rests.flatMap(({ question }) => (question ? [question.methodologyId] : [])))];
  const methodologies = useQueries({ queries: methodologyIds.map(methodologyQuery) });
  const methodologyOf = (id: string) => methodologies[methodologyIds.indexOf(id)]?.data;
  const first = rests[0]?.question && methodologyOf(rests[0].question.methodologyId);
  const { levels, strengths } = first ? scalesOf(first) : noScales;

  return (
    <LoadingState label="Loading the questions this statement rests on" count={1} loading={questions.isPending || questions.isFetching}>
      {!questions.isPending &&
        (questions.isError ? (
          <ErrorState onRetry={isRefusal(questions.error) ? undefined : () => void questions.refetch()}>
            {refusal(questions.error, {
              unavailable: "Evidence questions are not available yet.",
              fallback: "The questions this statement rests on could not be loaded.",
              notMember: "Only this topic's members can see its evidence questions.",
            })}
          </ErrorState>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Chip family="grey">Level: {labelOf(levels, guideline.level)}</Chip>
              {guideline.strength && <Chip family="grey">Strength: {labelOf(strengths, guideline.strength)}</Chip>}
            </div>
            {guideline.publishedLevel && (
              <p>
                The published guideline gives {labelOf(levels, guideline.publishedLevel)}
                {guideline.reason && `: ${guideline.reason}`}
              </p>
            )}
            <div>
              <h3 className="font-bold">Rests on</h3>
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
          </div>
        ))}
    </LoadingState>
  );
};

export default GuidelineFacts;
