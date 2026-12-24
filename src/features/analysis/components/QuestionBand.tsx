import type { Question } from "@metacensus/library-api";
import { Fragment } from "react";
import { PaperLink } from "@/features/papers";
import { holdsOf, stateLabel } from "../model/evidenceQuestion";
import { CategoryMark, personName, referenceCount, type Person } from "./shared";

type Props = { topicId: string; question: Question; people: readonly Person[]; narrow: boolean; hue: string };

/** What a row's band shows: its papers and its holders, and at a narrow width the columns the table drops. */
const QuestionBand = ({ topicId, question, people, narrow, hue }: Props) => {
  const holds = holdsOf(question);
  return (
    <div className="flex flex-col gap-1 text-sm">
      {narrow && (
        <p>
          <CategoryMark category={question.category} hue={hue} />
          {` · ${referenceCount(question.paperIds.length)}`}
        </p>
      )}
      <p>
        Papers:{" "}
        {question.paperIds.length === 0
          ? "No papers yet."
          : question.paperIds.map((paperId, i) => (
              <Fragment key={paperId}>
                {i > 0 && " · "}
                <PaperLink topicId={topicId} paperId={paperId} />
              </Fragment>
            ))}
      </p>
      <p>
        {holds.length === 0
          ? "No one holds it."
          : `Held by ${holds
              .map((h) => `${personName(people, h.userId)}${h.submitted ? ` (${stateLabel.answered.toLowerCase()})` : ""}`)
              .join(", ")}`}
      </p>
    </div>
  );
};

export default QuestionBand;
