import { useId } from "react";
import type { PaperMeta, RunLabels } from "@/features/reviewer-workspace/types";
import type { TreeNode } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { levelFieldLabel, scopeOf, sharedFieldsOf } from "@/features/reviewer-workspace/model/drilldown/shape";
import { ColumnHeading, ValueButton } from "./parts";
import { selectionKey, type Selection } from "./selection";

/** A selected level's shared values; each opens its evidence across the level's findings. */
export default function SharedDetail({
  paper,
  node,
  query,
  selectedKey,
  onSelect,
  labels,
}: {
  paper: PaperMeta;
  node: TreeNode;
  query: string;
  selectedKey: string;
  onSelect: (selection: Selection) => void;
  labels: RunLabels;
}) {
  const id = useId();
  const shared = sharedFieldsOf(labels, node);
  if (shared.length === 0) return null;
  const rowIndexes = node.rows.map((row) => row.row_index);
  const scopeLabel = scopeOf(node);
  return (
    <div className="pt-4">
      <ColumnHeading>
        What its {rowIndexes.length} {rowIndexes.length === 1 ? "finding shares" : "findings share"}
      </ColumnHeading>
      <div className="mt-2 flex flex-col gap-0.5">
        {shared.map(({ field, text }, index) => {
          const selection: Selection = { kind: "shared", paperId: paper.paper_id, field, scopeLabel, rowIndexes };
          const label = levelFieldLabel(labels, field);
          return (
            <div key={field} className="flex min-w-0 items-baseline gap-2">
              <span id={`${id}-label-${index}`} className="w-[7.5rem] shrink-0 break-words text-[11px] text-muted-foreground" title={field}>
                {label}
              </span>
              <ValueButton
                id={`${id}-value-${index}`}
                labelledBy={`${id}-label-${index} ${id}-value-${index}`}
                row={node.rows[0]!}
                field={field}
                text={text}
                query={query}
                title={`${label}, shared by ${rowIndexes.length} ${rowIndexes.length === 1 ? "finding" : "findings"}`}
                wrap
                selected={selectedKey === selectionKey(selection)}
                onSelect={() => onSelect(selection)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
