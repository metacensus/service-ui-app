import { useMemo, useState } from "react";
import type { PaperMeta, Row, RunLabels } from "@/features/reviewer-workspace/types";
import { DETAIL_GROUPS } from "@/features/reviewer-workspace/model/drilldown/fieldMap";
import {
  allFieldNames,
  cellText,
  humanizeDataWorkspaceField,
  isPopulated,
} from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { levelFieldLabel, levelsOf, usesFieldMap } from "@/features/reviewer-workspace/model/drilldown/shape";
import { ColumnHeading, ValueButton } from "./parts";
import { selectionKey, type Selection } from "./selection";

type SelectHandler = (selection: Selection) => void;

export default function RowDetail({
  paper,
  row,
  query,
  selectedKey,
  onSelect,
  groupVaryingCount,
  labels,
  compact = false,
  hiddenFields,
}: {
  paper: PaperMeta;
  row: Row;
  query: string;
  selectedKey: string;
  onSelect: SelectHandler;
  groupVaryingCount: number;
  labels: RunLabels;
  /** Narrow container (phone, or evidence pane open): one column, narrower labels. */
  compact?: boolean;
  /** Fields the text-highlight rule hid: left out of the list and of the empty-field count. */
  hiddenFields?: readonly string[];
}) {
  const [showEmpty, setShowEmpty] = useState(false);
  const detail = useMemo(() => {
    // A run read through its own schema: a group per row of the finding's lineage, the finding's own first.
    if (!usesFieldMap([row])) {
      const groups = [...levelsOf(row)].reverse().map((level) => ({
        id: `${level.key}`,
        label: level.entity ? humanizeDataWorkspaceField(level.entity) : "Extracted fields",
        fields: level.fields,
      }));
      const listed = new Set(groups.flatMap((group) => group.fields));
      const rest = allFieldNames([row]).filter((field) => !listed.has(field));
      return rest.length > 0 ? [...groups, { id: "other", label: "Other extracted fields", fields: rest }] : groups;
    }
    const consumed = new Set<string>();
    const groups = DETAIL_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      fields: group.fields.filter((field) => {
        if (consumed.has(field)) return false;
        consumed.add(field);
        return true;
      }),
    }));
    const rest = allFieldNames([row]).filter((field) => !consumed.has(field));
    if (rest.length > 0) {
      groups.push({ id: "other", label: "Other extracted fields", fields: rest });
    }
    return groups;
  }, [row]);

  const shownAsOwnLine = (field: string) => !hiddenFields?.includes(field);
  const present = (field: string) =>
    isPopulated(row, field) || Boolean(row.provenance[field]?.extraction_certainty);
  const emptyCount = detail
    .flatMap((group) => group.fields)
    .filter((field) => shownAsOwnLine(field) && !present(field)).length;

  return (
    <div className="pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <ColumnHeading>All extracted fields for this finding</ColumnHeading>
        <span className="text-[11px] text-muted-foreground">
          {paper.paper_id} · row_index {row.row_index} · {groupVaryingCount} fields vary
          across this group
        </span>
      </div>
      <div className={`mt-2 grid grid-cols-1 gap-x-6 gap-y-3 ${compact ? "" : "lg:grid-cols-2"}`}>
        {detail.map((group) => {
          const fields = group.fields.filter(
            (field) => shownAsOwnLine(field) && (showEmpty || present(field))
          );
          if (fields.length === 0) return null;
          return (
            <section key={group.id}>
              <div className="text-[11px] font-bold uppercase text-muted-foreground">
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
                      className={`${compact ? "w-[7.5rem]" : "w-[10rem]"} shrink-0 truncate text-[11px] text-muted-foreground`}
                      title={field}
                    >
                      {levelFieldLabel(labels, field)}
                    </span>
                    <ValueButton
                      row={row}
                      field={field}
                      text={cellText(row, field)}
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
          className="mt-2 text-[11px] text-muted-foreground underline decoration-dotted"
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
