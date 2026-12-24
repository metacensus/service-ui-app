import type { Question } from "@metacensus/library-api";
import { EmptyState } from "@metacensus/library-ui";
import { categoryHues } from "../model/colour";
import { heldBy } from "../model/evidenceQuestion";
import { CategoryHue, HoldButton, QuestionLink, referenceCount, StateGlyph } from "./shared";

type Props = { topicId: string; questions: readonly Question[]; userId: string | undefined };

/** The signed-in member's questions, open ones first; listed, not dealt. */
const MyQueue = ({ topicId, questions, userId }: Props) => {
  const hues = categoryHues(questions);
  const { open, answered } = heldBy(questions, userId);
  const queue = [
    ...open.map((q) => ({ q, state: "held" as const })),
    ...answered.map((q) => ({ q, state: "answered" as const })),
  ];
  if (queue.length === 0) {
    return (
      <EmptyState>
        Nothing is waiting for you. Claim a question in <a href="#analysis-all">All questions</a> to answer it paper by
        paper.
      </EmptyState>
    );
  }
  return (
    <ul className="mt-2 flex flex-col">
      {queue.map(({ q, state }) => (
        <li key={q.id} className="flex items-center gap-2 py-1">
          <StateGlyph state={state} />
          <CategoryHue category={q.category} hue={hues.get(q.category)!} />
          <span className="min-w-0 flex-1 truncate" title={q.text}>
            <QuestionLink topicId={topicId} question={q} copy="queue" />
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">{referenceCount(q.paperIds.length)}</span>
          <span className="shrink-0">
            <HoldButton topicId={topicId} question={q} userId={userId} />
          </span>
        </li>
      ))}
    </ul>
  );
};

export default MyQueue;
