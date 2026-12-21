import type { FrameRead } from "../../data/api-schema";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";

/** The table's rows; the grid itself is yet to come, and the tab holds the count. */
export function RowsTab({ table }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable }) {
  return <p className="text-sm text-muted-foreground">{rowsLabel(table.rows)}</p>;
}
