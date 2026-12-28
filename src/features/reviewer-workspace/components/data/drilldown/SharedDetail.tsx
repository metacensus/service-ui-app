import { useId } from "react";
import type { RunTerms } from "@metacensus/library-ui";
import type { PaperMeta } from "@/features/reviewer-workspace/types";
import type { TreeNode } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { scopeOf, sharedFieldsOf } from "@/features/reviewer-workspace/model/drilldown/shape";
import { ColumnHeading, ValueButton } from "./parts";
import { selectionKey, type Selection } from "./selection";

/** A selected level's shared values; each opens its evidence across the level's findings. */
export default function SharedDetail({
  paper,
  node,
  query,
  selectedKey,
  onSelect,
  terms,
}: {
  paper: PaperMeta;
  node: TreeNode;
  query: string;
  selectedKey: string;
  onSelect: (selection: Selection) => void;
  terms: RunTerms;
}) {
  const id = useId();
  const shared = sharedFieldsOf(terms, node);
  if (shared.length === 0) return null;
  const rowIndexes = node.rows.map((row) => row.row_index);
  const scopeLabel = scopeOf(node);
  return (
    <div className="pt-4">
      <ColumnHeading>
        What its {rowIndexes.length} {rowIndexes.length === 1 ? "finding shares" : "findings share"}
      </ColumnHeading>
      <div className="mt-2 flex flex-col gap-0.5">
        {shared.map(({ field, name, text }, index) => {
          const selection: Selection = { kind: "shared", paperId: paper.paper_id, field, scopeLabel, rowIndexes };
          return (
            <div key={field} className="flex min-w-0 items-baseline gap-2">
              <span id={`${id}-label-${index}`} className="w-[7.5rem] shrink-0 break-words text-caption text-muted-foreground">
                {name}
              </span>
              <ValueButton
                id={`${id}-value-${index}`}
                labelledBy={`${id}-label-${index} ${id}-value-${index}`}
                row={node.rows[0]!}
                field={field}
                text={text}
                query={query}
                title={`${name}, shared by ${rowIndexes.length} ${rowIndexes.length === 1 ? "finding" : "findings"}`}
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
