import type { Result } from "@metacensus/library-api";

import type { Column } from "../../model/schemaColumns";
import { shownOf } from "../../model/schemaMarks";
import { KindIcon, KINDS } from "./kinds";

/** One row's values beside the grid, a line per column with a mark: its name, then its value as shown. */
export function RowPanel({ row, number, columns, labels, currentId }: { row: Result["rows"][number] | undefined; number: number; columns: Column[]; labels: Map<string, string>; currentId: (vocabulary: string, id: string) => string }) {
  if (!row) return <p className="text-sm text-muted-foreground">Point at a row to see its values.</p>;
  return (
    <div>
      <h3 className="text-sm font-medium">
        Row {number.toLocaleString("en-US")} <span className="font-normal text-muted-foreground">· {row.key}</span>
      </h3>
      <dl className="mt-2 flex flex-col gap-1.5 text-sm">
        {columns.flatMap((column) => {
          const shown = shownOf(row, column, labels, currentId);
          if (!shown) return [];
          return [
            <div className="flex flex-col" data-column={column.field} key={column.field}>
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground [--mc-icon-size:14px]">
                <KindIcon of={shown.mark} />
                {column.name}
              </dt>
              <dd className="m-0 break-words">
                {shown.label !== undefined && <span>{shown.label}</span>}
                {shown.wording ? <span className={`${KINDS.wording.className}${shown.label === undefined ? "" : " ml-1.5"}`}>“{shown.wording}”</span> : null}
                {shown.mark === "gap" && <span className="text-muted-foreground">{shown.reason || "no reason given"}</span>}
                {shown.text !== undefined && <span>{shown.text}</span>}
              </dd>
            </div>,
          ];
        })}
      </dl>
    </div>
  );
}
