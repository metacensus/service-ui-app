import { useMemo, useState } from "react";
import { runFieldNames, type RunTerms } from "@metacensus/library-ui";
import type { PaperMeta, Row } from "@/features/reviewer-workspace/types";
import {
  allFieldNames,
  tableCellText,
  isPopulated,
} from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { levelLabel, levelName, levelsOf } from "@/features/reviewer-workspace/model/drilldown/shape";
import { ColumnHeading, ValueButton } from "./parts";
import { selectionKey, type Selection } from "./selection";

type SelectHandler = (selection: Selection) => void;

export default function RowDetail({
  paper,
  paperName,
  row,
  query,
  selectedKey,
  onSelect,
  terms,
  compact = false,
}: {
  paper: PaperMeta;
  /** The paper as its readers cite it. */
  paperName: string;
  row: Row;
  query: string;
  selectedKey: string;
  onSelect: SelectHandler;
  terms: RunTerms;
  /** Narrow container (phone, or evidence pane open): one column, narrower labels. */
  compact?: boolean;
}) {
  const [showEmpty, setShowEmpty] = useState(false);
  const detail = useMemo(() => {
    // A group per row of the finding's lineage, the finding's own first.
    const groups = [...levelsOf(row)].reverse().map((level) => ({
      id: level.key,
      label: levelName(level),
      entity: level.entity,
      fields: level.fields,
    }));
    const listed = new Set(groups.flatMap((group) => group.fields));
    const rest = allFieldNames([row]).filter((field) => !listed.has(field));
    return rest.length > 0 ? [...groups, { id: "other", label: "Other extracted fields", entity: "", fields: rest }] : groups;
  }, [row]);

  const present = (field: string) =>
    isPopulated(row, field) || Boolean(row.provenance[field]?.extraction_certainty);
  const emptyCount = detail
    .flatMap((group) => group.fields)
    .filter((field) => !present(field)).length;

  return (
    <div className="pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <ColumnHeading>All extracted fields for this finding</ColumnHeading>
        <span className="text-caption text-muted-foreground">
          {[paperName, ...levelsOf(row).map((level) => levelLabel(terms, row, level))].join(" › ")}
        </span>
      </div>
      <div className={`mt-2 grid grid-cols-1 gap-x-6 gap-y-3 ${compact ? "" : "lg:grid-cols-2"}`}>
        {detail.map((group) => {
          const fields = group.fields.filter((field) => showEmpty || present(field));
          if (fields.length === 0) return null;
          return (
            <section key={group.id}>
              <div className="text-caption font-bold uppercase text-muted-foreground">
                {group.label}
              </div>
              <div className="mt-1 flex flex-col gap-0.5">
                {fields.map((field) => {
                  const selection: Selection = {
                    kind: "row",
                    paperId: paper.paper_id,
                    rowIndex: row.row_index,
                    field,
                  };
                  return (
                  <div key={field} className="flex min-w-0 items-baseline gap-2">
                    <span
                      className={`${compact ? "w-[7.5rem]" : "w-[10rem]"} shrink-0 truncate text-caption text-muted-foreground`}
                    >
                      {runFieldNames(group.entity, [field])[0]}
                    </span>
                    <ValueButton
                      row={row}
                      field={field}
                      text={tableCellText(terms, row, field)}
                      query={query}
                      wrap
                      selected={selectedKey === selectionKey(selection)}
                      onSelect={() => onSelect(selection)}
                    />
                  </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {emptyCount > 0 && (
        <button
          type="button"
          className="mt-2 text-caption text-muted-foreground underline decoration-dotted"
          onClick={() => setShowEmpty((value) => !value)}
        >
          {showEmpty
            ? `Hide ${emptyCount} fields with no recorded value`
            : `Show ${emptyCount} fields with no recorded value`}
        </button>
      )}
    </div>
  );
}
