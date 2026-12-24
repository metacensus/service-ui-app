import type { PaperMeta, RunLabels } from "@/features/reviewer-workspace/types";
import type { TreeNode } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { levelFieldLabel, sharedFieldsOf } from "@/features/reviewer-workspace/model/drilldown/shape";
import { ColumnHeading, ValueButton } from "./parts";
import { selectionKey, type Selection } from "./selection";

/** A selected level's shared values; each opens its evidence across the level's findings. */
export default function SharedDetail({
  paper,
  node,
  scopeLabel,
  query,
  selectedKey,
  onSelect,
  labels,
}: {
  paper: PaperMeta;
  node: TreeNode;
  scopeLabel: string;
  query: string;
  selectedKey: string;
  onSelect: (selection: Selection) => void;
  labels: RunLabels;
}) {
  const shared = sharedFieldsOf(labels, node);
  if (shared.length === 0) return null;
  const rowIndexes = node.rows.map((row) => row.row_index);
  return (
    <div className="pt-4">
      <ColumnHeading>
        What its {rowIndexes.length} {rowIndexes.length === 1 ? "finding shares" : "findings share"}
      </ColumnHeading>
      <div className="mt-2 flex flex-col gap-0.5">
        {shared.map(({ field, text }) => {
          const selection: Selection = { kind: "shared", paperId: paper.paper_id, field, scopeLabel, rowIndexes };
          return (
            <div key={field} className="flex min-w-0 items-baseline gap-2">
              <span className="w-[7.5rem] shrink-0 truncate text-[11px] text-muted-foreground" title={field}>
                {levelFieldLabel(labels, field)}
              </span>
              <ValueButton
                row={node.rows[0]!}
                field={field}
                text={text}
                query={query}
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
