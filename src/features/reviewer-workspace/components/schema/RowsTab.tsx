import { rowsLabel } from "../../model/schemaRecords";

/** The table's rows; the grid itself is yet to come, and the tab holds the count. */
export function RowsTab({ rows }: { rows: number }) {
  return <p className="text-sm text-muted-foreground">{rowsLabel(rows)}</p>;
}
