import type { CSSProperties } from "react";
import { Button, DataTable, ForestPlot, type DataTableColumn } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { useUsers } from "@/features/members";
import { memberLabel } from "../memberLabel";
import { Headline } from "../result/Headline";
import { MEASURES, formatNumber } from "../result/model";
import { between, changeWords } from "../shelf/history";
import { useRevisions } from "../shelf/revisions";
import type { ShelfState } from "../shelf/useShelf";
import { CELLS, changed, columnOf, orderIn, shared, type Column, type Side } from "./model";

export type CompareViewProps = {
  /** Two or three results, oldest first. */
  sides: readonly Side[];
  name: (paperId: string) => string;
  onClose: () => void;
};

/** The container width at which each count of plots sits side by side: a plot is 504px wide at least, so two need 66rem and three 98rem. Below it they stack. */
const SIDE_BY_SIDE: Record<number, string> = { 2: "@[66rem]:grid-cols-(--columns)", 3: "@[98rem]:grid-cols-(--columns)" };

/** Each later result against the first: what differs between their revisions. */
const differs = (sides: readonly Side[], name: CompareViewProps["name"]) =>
  sides.slice(1).map((side) => {
    const changes = between(sides[0]!.revision, side.revision);
    return `Result ${side.number} against Result ${sides[0]!.number}: ${changes ? changeWords(changes, name) : "reading their revisions…"}`;
  });

type TableRow = { id: string; result: string; column: Column };

/** Results compared: what differs between their revisions, a column each,
 *  stacked where the comparison is too narrow for two plots side by side, with its
 *  headline and a forest plot on one scale and one row order, and a table of
 *  their figures with what changed from the first in bold. */
export function CompareView({ sides, name, onClose }: CompareViewProps) {
  const columns = sides.map((side) => columnOf(side, name));
  const { order, mixed, plot } = shared(columns);
  const rows: TableRow[] = columns.map((column) => ({ id: column.side.analysis.id, result: `Result ${column.side.number}`, column }));
  const table: DataTableColumn<TableRow>[] = [
    { key: "result", header: "Result" },
    ...CELLS.map(({ key, header }) => ({
      key,
      header,
      value: (row: TableRow) => row.column.cells[key],
      render: (row: TableRow) => (changed(columns, row.column, key) ? <strong data-changed="">{row.column.cells[key]}</strong> : row.column.cells[key]),
    })),
  ];
  return (
    <section aria-label="Comparison" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1 text-sm">
          {differs(sides, name).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {mixed && <p>Their measures differ, so each plot keeps a scale of its own.</p>}
        </div>
        <Button variant="secondary" size="compact" onClick={onClose}>
          Close comparison
        </Button>
      </div>
      <div className="@container">
        <div className={`grid gap-6 ${SIDE_BY_SIDE[columns.length] ?? ""}`} style={{ "--columns": `repeat(${columns.length}, minmax(0, 1fr))` } as CSSProperties}>
          {columns.map((column) => (
            <div key={column.side.analysis.id} className="flex min-w-0 flex-col gap-3">
              <p className="text-sm font-semibold">{column.title}</p>
              {column.headlineOf && <p className="text-sm">{column.headlineOf}</p>}
              {column.headline ? (
                <Headline size={32} countKey={column.side.analysis.id} measure={MEASURES[column.measure].name} {...column.headline} />
              ) : (
                <p className="text-mc-2xl leading-none font-semibold">Not poolable</p>
              )}
              {order.length > 0 && (
                <ForestPlot
                  label={`Result ${column.side.number}'s forest plot`}
                  measure={MEASURES[column.measure].name}
                  studies={[...column.studies.values()]}
                  pooled={column.pooled}
                  {...plot(column)}
                  level={95}
                  order={orderIn(column, order, name)}
                  format={formatNumber}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <DataTable label="Compared figures" rows={rows} columns={table} rowKey={(row) => row.id} filterLabel="" />
    </section>
  );
}

/** The ticked results compared, each with the revision it ran from and its member. */
const Compare = ({ topicId, shelf }: { topicId: string; shelf: ShelfState }) => {
  const analyses = shelf.comparing ?? [];
  const revision = useRevisions(topicId, analyses);
  const { name } = useTopicPapers(topicId);
  const users = useUsers();
  const sides: Side[] = analyses.map((analysis) => ({
    analysis,
    number: shelf.analyses.indexOf(analysis) + 1,
    revision: revision(analysis),
    member: memberLabel(users, analysis.userId).label,
  }));
  return <CompareView sides={sides} name={name} onClose={() => shelf.compare(false)} />;
};

export default Compare;
