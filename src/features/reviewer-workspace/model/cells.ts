import type { AnalysisCell, Result, Run } from "@metacensus/library-api";
import { fieldNamer } from "./fieldNames";

/** Where Data shows a cited cell: the paper, the finding's index among its rows, and the cell's field by its name there. */
export type CellLocation = { paperId: string; rowIndex: number; field: string };

/**
 * The finding that shows `cell`: Data lists one finding per row without
 * children, with its ancestors' cells, so a cell of a row that has children is
 * shown on the first finding beneath it. `null` where no result holds the row.
 */
export function locateCell(results: readonly Result[], cell: AnalysisCell, run: Run): CellLocation | null {
  for (const result of results) {
    const byKey = new Map(result.rows.map((row) => [row.key, row]));
    const row = byKey.get(cell.rowId);
    if (!row) continue;
    const parents = new Set(result.rows.map((row) => row.parentKey).filter(Boolean));
    const leaves = result.rows.filter((row) => !parents.has(row.key));
    const rowIndex = leaves.findIndex((leaf) => {
      // Stops at a row already seen, so a malformed cycle ends.
      const seen = new Set<string>();
      for (let row = byKey.get(leaf.key); row && !seen.has(row.key); row = byKey.get(row.parentKey)) {
        if (row.key === cell.rowId) return true;
        seen.add(row.key);
      }
      return false;
    });
    if (rowIndex >= 0)
      return { paperId: result.paperId, rowIndex, field: fieldNamer(run, result.schemaVersion)(row.entity, cell.field) };
  }
  return null;
}
