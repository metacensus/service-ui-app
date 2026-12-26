import { Button, Checkbox, DataTable, Dialog, type DataTableColumn } from "@metacensus/library-ui";
import type { HistoryRow } from "./history";

export type AllResultsProps = {
  open: boolean;
  onClose: () => void;
  rows: HistoryRow[];
  /** The ids that can be ticked: the results that have ended and not failed. */
  comparable: ReadonlySet<string>;
  ticked: readonly string[];
  onTicked: (ids: readonly string[]) => void;
  most: number;
  onCompare: () => void;
};

const COLUMNS: DataTableColumn<HistoryRow>[] = [
  { key: "number", header: "Result" },
  { key: "changed", header: "What changed" },
  { key: "headline", header: "Headline" },
  { key: "k", header: "k" },
  { key: "iSquared", header: "I²" },
  { key: "by", header: "By", value: (row) => row.byName, render: (row) => row.by },
  { key: "when", header: "When" },
];

// stand-in: https://github.com/metacensus/library-ui/issues/613
/** Every result of the exploration in a drawer on the end edge, a row each,
 *  ticked to compare as the shelf's tabs are. DataTable's own selection
 *  cannot disable one row, so each row's checkbox is a cell of its own,
 *  disabled where the shelf's is. */
export function AllResults({ open, onClose, rows, comparable, ticked, onTicked, most, onCompare }: AllResultsProps) {
  const pick: DataTableColumn<HistoryRow> = {
    key: "pick",
    header: "Compare",
    value: (row) => (ticked.includes(row.id) ? 1 : 0),
    render: (row) => {
      const on = ticked.includes(row.id);
      return (
        <Checkbox
          label={<span className="sr-only">Compare Result {row.number}</span>}
          checked={on}
          disabled={!comparable.has(row.id) || (!on && ticked.length >= most)}
          onChange={(event) => onTicked(event.target.checked ? [...ticked, row.id] : ticked.filter((id) => id !== row.id))}
        />
      );
    },
  };
  return (
    <Dialog side="end" open={open} onClose={onClose} title={`All results (${rows.length})`} size="medium">
      <div className="flex flex-col gap-4">
        <DataTable label="All results" rows={rows} columns={[COLUMNS[0]!, pick, ...COLUMNS.slice(1)]} rowKey={(row) => row.id} filterLabel="" />
        <Button variant="secondary" className="self-start" disabled={ticked.length < 2} onClick={onCompare}>
          Compare
        </Button>
      </div>
    </Dialog>
  );
}
