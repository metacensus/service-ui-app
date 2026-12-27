import type { Question } from "@metacensus/library-api";
import { EmptyState, Choice } from "@metacensus/library-ui";
import { useState } from "react";
import { useClaimAll } from "../hooks/useEvidenceQuestions";
import type { SetPlace } from "../hooks/usePlace";
import { VIEWS, type AnalysisPlace, type AnalysisView } from "../model/place";
import { addressed, type QuestionTableState } from "../model/questionTable";
import ClaimAllShown from "./ClaimAllShown";
import QuestionsByCategory from "./QuestionsByCategory";
import QuestionsByPerson from "./QuestionsByPerson";
import QuestionsByStatus from "./QuestionsByStatus";
import type { Person } from "./shared";

const VIEW_LABELS: Record<AnalysisView, string> = { category: "By category", status: "By status", person: "By person" };
const OPTIONS = VIEWS.map((value) => ({ value, label: VIEW_LABELS[value] }));

type Props = {
  topicId: string;
  questions: readonly Question[];
  people: readonly Person[];
  userId: string | undefined;
  place: AnalysisPlace;
  onPlace: SetPlace;
};

const AllQuestions = ({ topicId, questions, people, userId, place, onPlace }: Props) => {
  const { view } = place;
  const [pageSize, setPageSize] = useState(25);
  const table: QuestionTableState = {
    q: place.q,
    category: place.category,
    state: place.state,
    sort: place.sort,
    page: place.page,
    pageSize,
    open: place.open,
  };
  const onTableChange = ({ pageSize: size, ...change }: Partial<QuestionTableState>) => {
    if (size !== undefined) setPageSize(size);
    onPlace(change);
  };
  const claim = useClaimAll(topicId);
  if (questions.length === 0) {
    return <EmptyState title="No evidence questions yet.">
Once the topic&rsquo;s review sets them, they appear here, and you claim one to answer it paper by paper.
</EmptyState>;
  }
  return (
    <div className="mt-2 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choice look="segments" label="Group questions" options={OPTIONS} value={view} onChange={(next: AnalysisView) => onPlace({ view: next })} />
        {view !== "category" && <ClaimAllShown shown={addressed(questions, people, table)} pageSize={Infinity} matching={false} userId={userId} claim={claim} />}
      </div>
      {view === "category" && (
        <QuestionsByCategory
          topicId={topicId}
          questions={questions}
          people={people}
          userId={userId}
          table={table}
          onTableChange={onTableChange}
          failed={claim.data}
          onHeld={claim.reset}
          actions={(shown) => <ClaimAllShown shown={shown} pageSize={pageSize} page={table.page} matching userId={userId} claim={claim} />}
        />
      )}
      {view === "status" && <QuestionsByStatus topicId={topicId} questions={questions} people={people} userId={userId} />}
      {view === "person" && <QuestionsByPerson topicId={topicId} questions={questions} people={people} />}
    </div>
  );
};

export default AllQuestions;
