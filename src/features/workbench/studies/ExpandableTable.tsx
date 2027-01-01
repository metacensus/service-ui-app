import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { DataTable, type DataTableColumn } from "@metacensus/library-ui";

// stand-in: https://github.com/metacensus/library-ui/issues/611
/** DataTable rows that expand in place to a full-width band of detail, with a
 *  per-row action: the shape https://github.com/metacensus/library-ui/issues/611 asks for. The first column holds
 *  each row's toggle; an open row is followed by a row of its own whose one
 *  cell spans every column. The table's pager is hidden, since a band is a
 *  row to it. */
export type ExpandableTableProps<R> = {
  label: string;
  rows: R[];
  /** The columns; the first holds each row's toggle. */
  columns: DataTableColumn<R>[];
  rowKey: (row: R) => string;
  /** What names a row's toggle: "Expand <name>". */
  rowLabel: (row: R) => string;
  /** The band beneath an open row. */
  detail: (row: R) => ReactNode;
  /** The action in the row's last cell. */
  action?: (row: R) => ReactNode;
  /** Keys open at first. */
  defaultExpanded?: string[];
  empty?: ReactNode;
};

type Line<R> = { row: R; band: boolean };

export function ExpandableTable<R>({
  rows,
  columns,
  rowKey,
  rowLabel,
  detail,
  action,
  defaultExpanded = [],
  ...table
}: ExpandableTableProps<R>) {
  const [open, setOpen] = useState(() => new Set(defaultExpanded));
  const toggle = (key: string) =>
    setOpen((held) => {
      const next = new Set(held);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const lines = rows.flatMap((row): Line<R>[] => [{ row, band: false }, ...(open.has(rowKey(row)) ? [{ row, band: true }] : [])]);
  const spanned = columns.length + (action ? 1 : 0);
  // The band's cell spans the row; the cells after it are hidden by the wrapper's rule.
  const span = (cell: HTMLElement | null) => cell?.closest("td")?.setAttribute("colspan", String(spanned));

  const lineColumn = (column: DataTableColumn<R>, at: number): DataTableColumn<Line<R>> => ({
    key: column.key,
    header: column.header,
    value: ({ row }) => column.value?.(row) ?? "",
    render: ({ row, band }, view) => {
      if (band) {
        return at === 0 ? (
          <div ref={span} data-band role="region" aria-label={`Data drawn from ${rowLabel(row)}`} className="py-2 pl-6 font-normal">
            {detail(row)}
          </div>
        ) : null;
      }
      const content = column.render ? column.render(row, view) : String(column.value?.(row) ?? "");
      if (at !== 0) return content;
      const expanded = open.has(rowKey(row));
      return (
        <div className="flex items-start gap-2">
          <button
            type="button"
            className="mt-0.5 shrink-0"
            aria-expanded={expanded}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${rowLabel(row)}`}
            onClick={() => toggle(rowKey(row))}
          >
            {expanded ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
          </button>
          <span className="[&_.mc-entity-ref]:wrap-break-word">{content}</span>
        </div>
      );
    },
  });
  const shown: DataTableColumn<Line<R>>[] = [
    ...columns.map(lineColumn),
    ...(action
      ? [{ key: "action", header: "Action", value: () => "", render: ({ row, band }: Line<R>) => (band ? null : action(row)) }]
      : []),
  ];
  return (
    <div className="[&_.mc-pager]:hidden [&_td]:align-top [&_tr:has([data-band])>td:not(:first-child)]:hidden">
      <DataTable
        rows={lines}
        columns={shown}
        rowKey={({ row, band }) => `${rowKey(row)}${band ? "#band" : ""}`}
        defaultPageSize={1000}
        pageSizes={[1000]}
        {...table}
      />
    </div>
  );
}
