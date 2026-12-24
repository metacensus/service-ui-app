import type { Question } from "@metacensus/library-api";
import { EmptyState, SegmentedControl } from "@metacensus/library-ui";
import { useState } from "react";
import { useClaimAll } from "../hooks/useEvidenceQuestions";
import { INITIAL_TABLE, shownQuestions } from "../model/questionTable";
import ClaimAllShown from "./ClaimAllShown";
import QuestionsByCategory from "./QuestionsByCategory";
import QuestionsByPerson from "./QuestionsByPerson";
import QuestionsByStatus from "./QuestionsByStatus";
import type { Person } from "./shared";

const VIEWS = [
  { value: "category", label: "By category" },
  { value: "status", label: "By status" },
  { value: "person", label: "By person" },
] as const;
const NONE: ReadonlyMap<string, unknown> = new Map();

type View = (typeof VIEWS)[number]["value"];

type Props = {
  topicId: string;
  questions: readonly Question[];
  people: readonly Person[];
  userId: string | undefined;
  initialView?: View;
};

const AllQuestions = ({ topicId, questions, people, userId, initialView = "category" }: Props) => {
  const [view, setView] = useState<View>(initialView);
  const [table, setTable] = useState(INITIAL_TABLE);
  const claim = useClaimAll(topicId);
  if (questions.length === 0) {
    return <EmptyState>No evidence questions yet. Once the topic&rsquo;s review sets them, they appear here, and you claim one to answer it paper by paper.</EmptyState>;
  }
  const shown = shownQuestions(questions, people, table);
  return (
    <div className="mt-2 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Group questions" options={VIEWS} value={view} onChange={setView} />
        {view === "category" && <ClaimAllShown shown={shown} userId={userId} claim={claim} />}
      </div>
      {view === "category" && (
        <QuestionsByCategory
          topicId={topicId}
          questions={questions}
          shown={shown}
          people={people}
          userId={userId}
          table={table}
          onTableChange={setTable}
          failed={claim.data ?? NONE}
        />
      )}
      {view === "status" && <QuestionsByStatus topicId={topicId} questions={questions} people={people} userId={userId} />}
      {view === "person" && <QuestionsByPerson topicId={topicId} questions={questions} people={people} />}
    </div>
  );
};

export default AllQuestions;
