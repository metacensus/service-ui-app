import type { Methodology } from "@metacensus/library-api";
import { ErrorState, LoadingState } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { questionGradesQuery } from "../queries";
import { labelOf } from "../model/guideline";
import { isRefusal, refusal } from "../model/refusal";
import { gradeOptions } from "../model/review";
import { personName, type Person } from "../model/evidenceQuestion";

type RestingGradesProps = {
  topicId: string;
  questionId: string;
  people: readonly Person[];
  methodology: Methodology | undefined;
};

export const RestingGrades = ({ topicId, questionId, people, methodology }: RestingGradesProps) => {
  const grades = useQuery(questionGradesQuery(topicId, questionId));
  const options = methodology ? gradeOptions(methodology) : [];
  return (
    <LoadingState label="Loading the members' grades" count={1} loading={grades.isPending || grades.isFetching}>
      {!grades.isPending &&
        (grades.isError ? (
          <ErrorState onRetry={isRefusal(grades.error) ? undefined : () => void grades.refetch()}>
            {refusal(grades.error, {
              unavailable: "Members' grades are not available yet.",
              fallback: "The members' grades could not be loaded.",
              notMember: "Only this topic's members can see its grades.",
            })}
          </ErrorState>
        ) : (
          <ul className="mt-1 flex flex-col gap-1">
            {grades.data.map((grade) => (
              <li key={grade.userId}>
                {personName(people, grade.userId)}: {labelOf(options, grade.grade)}
                {grade.reason && <span className="text-mc-ink-secondary"> — {grade.reason}</span>}
              </li>
            ))}
          </ul>
        ))}
    </LoadingState>
  );
};
