import type { Question } from "@metacensus/library-api";
import { Button, DataTable, type DataTableColumn, type DataTableFacets } from "@metacensus/library-ui";
import { useState } from "react";
import useNarrow from "@/hooks/useNarrow";
import { HOLD_WORDS } from "../hooks/useEvidenceQuestions";
import { categoryHues } from "../model/colour";
import { categoriesOf, holdOf, QUESTION_STATES, stateLabel, stateOf } from "../model/evidenceQuestion";
import { facetCounts, pageOf, type QuestionTableState } from "../model/questionTable";
import { refusal } from "../model/refusal";
import QuestionBand from "./QuestionBand";
import {
  CategoryHue,
  CategoryMark,
  holderNames,
  HoldButton,
  QuestionLink,
  StateChip,
  StateGlyph,
  type Person,
} from "./shared";

type Props = {
  topicId: string;
  questions: readonly Question[];
  shown: readonly Question[];
  people: readonly Person[];
  userId: string | undefined;
  table: QuestionTableState;
  onTableChange: (change: Partial<QuestionTableState>) => void;
  failed: ReadonlyMap<string, unknown> | undefined;
  onHeld: () => void;
};

const WIDE = ["text", "category", "papers", "state", "holders", "hold"];
const NARROW = ["text", "state", "hold"];

const QuestionsByCategory = ({ topicId, questions, shown, people, userId, table, onTableChange, failed, onHeld }: Props) => {
  const narrow = useNarrow();
  const [chosen, setChosen] = useState<{ narrow: boolean; keys: string[] }>();
  const visibleColumns = chosen?.narrow === narrow ? chosen.keys : narrow ? NARROW : WIDE;
  const hues = categoryHues(questions);
  const { rows, page } = pageOf(shown, table);

  const columns: DataTableColumn<Question>[] = [
    {
      key: "text",
      header: "Question",
      sortable: true,
      value: (q) => q.text,
      render: (q) => (
        <span className="inline-flex items-center gap-2 [overflow-wrap:anywhere]">
          {narrow && <CategoryHue category={q.category} hue={hues.get(q.category)!} />}
          <QuestionLink topicId={topicId} question={q} />
        </span>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortable: true,
      value: (q) => q.category,
      render: (q) => <CategoryMark category={q.category} hue={hues.get(q.category)!} />,
      facet: categoriesOf(questions),
      facetCounts: facetCounts(questions, people, table, "category"),
    },
    { key: "papers", header: "References", sortable: true, value: (q) => q.paperIds.length },
    {
      key: "state",
      header: "Status",
      sortable: true,
      value: (q) => stateLabel[stateOf(q)],
      render: (q) => (narrow ? <StateGlyph state={stateOf(q)} /> : <StateChip state={stateOf(q)} />),
      facet: QUESTION_STATES.map((k) => stateLabel[k]),
      facetCounts: facetCounts(questions, people, table, "state"),
    },
    { key: "holders", header: "Held by", value: (q) => holderNames(q, people) },
    {
      key: "hold",
      header: "Claim",
      render: (q) => {
        const reason = failed?.has(q.id) && !holdOf(q, userId) ? refusal(failed.get(q.id), HOLD_WORDS) : undefined;
        const reasonId = `claim-reason-${q.id}`;
        return (
          <span className="inline-flex flex-col items-start gap-1">
            <HoldButton
              topicId={topicId}
              question={q}
              userId={userId}
              onSaved={onHeld}
              compact={narrow}
              describedBy={reason ? reasonId : undefined}
            />
            {reason && <span id={reasonId}>{reason}</span>}
          </span>
        );
      },
    },
  ];

  const facets: DataTableFacets = {};
  if (table.category.length > 0) facets.category = table.category;
  if (table.state.length > 0) facets.state = table.state.map((k) => stateLabel[k]);

  const hiddenFacet = table.category.length > 0 && !visibleColumns.includes("category");

  return (
    <>
      {hiddenFacet && (
        <p className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{`Category: ${table.category.join(", ")}`}</span>
          <Button variant="secondary" onClick={() => onTableChange({ category: [], page: 0 })}>
            Clear category filter
          </Button>
        </p>
      )}
      <DataTable
        label="Questions"
        className="max-md:[&_.mc-table_th:not(:has(>.mc-data-table-head))]:px-1 max-md:[&_.mc-table_td]:px-1 max-md:[&_.mc-data-table-head]:px-1"
        filterLabel="Filter questions"
        rows={rows}
        total={shown.length}
        columns={columns}
        rowKey={(q) => q.id}
        filter={table.q}
        onFilterChange={(q) => onTableChange({ q, page: 0 })}
        facets={facets}
        onFacetsChange={(next) =>
          onTableChange({
            category: next.category ?? [],
            state: QUESTION_STATES.filter((k) => next.state?.includes(stateLabel[k])),
            page: 0,
          })
        }
        sort={table.sort}
        onSortChange={(sort) => onTableChange({ sort, page: 0 })}
        page={page}
        onPageChange={(next) => onTableChange({ page: next })}
        pageSize={table.pageSize}
        onPageSizeChange={(pageSize) => onTableChange({ pageSize, page: 0 })}
        visibleColumns={visibleColumns}
        onVisibleColumnsChange={(keys) => setChosen({ narrow, keys })}
        detail={(q) => (
          <QuestionBand topicId={topicId} question={q} people={people} narrow={narrow} hue={hues.get(q.category)!} />
        )}
        detailLabel={(q) => `Papers and holders: ${q.text}`}
        expanded={table.open}
        onExpandedChange={(keys) => onTableChange({ open: keys.map(String) })}
      />
    </>
  );
};

export default QuestionsByCategory;
