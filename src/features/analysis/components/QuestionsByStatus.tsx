import type { Question } from "@metacensus/library-api";
import { EmptyState } from "@metacensus/library-ui";
import { QUESTION_STATES, groupBy, stateLabel, stateOf } from "../model/evidenceQuestion";
import { categoryHues } from "../model/colour";
import { CategoryMark, holderNames, HoldButton, QuestionLink, referenceCount, StateChip, type Person } from "./shared";

type Props = {
  topicId: string;
  questions: readonly Question[];
  people: readonly Person[];
  userId: string | undefined;
};

const QuestionsByStatus = ({ topicId, questions, people, userId }: Props) => {
  const bands = groupBy(questions, QUESTION_STATES, stateOf);
  const hues = categoryHues(questions);
  const holders = (q: Question) => holderNames(q, people);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {QUESTION_STATES.map((state) => (
        <section key={state} aria-label={stateLabel[state]} className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 font-bold">
            <StateChip state={state} />
            <span className="text-sm text-muted-foreground">{bands[state].length}</span>
          </h3>
          {bands[state].length === 0 ? (
            <EmptyState title={`No ${stateLabel[state].toLowerCase()} questions.`} />
          ) : (
            <ul className="flex flex-col gap-2">
              {bands[state].map((q) => (
                <li key={q.id} className="rounded-md border p-3" style={{ borderLeft: `4px solid ${hues.get(q.category)}` }}>
                  <p>
                    <QuestionLink topicId={topicId} question={q} />
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <CategoryMark category={q.category} hue={hues.get(q.category)!} />
                    {` · ${referenceCount(q.paperIds.length)}`}
                    {holders(q) !== "" && ` · ${holders(q)}`}
                  </p>
                  <p className="mt-2">
                    <HoldButton topicId={topicId} question={q} userId={userId} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
};

export default QuestionsByStatus;
