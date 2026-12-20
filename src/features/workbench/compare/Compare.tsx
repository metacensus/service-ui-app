import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, DataTable, type DataTableColumn } from "@metacensus/library-ui";
import { papersQuery } from "@/features/papers/data/papers";
import { useUsers } from "@/features/members";
import { memberLabel } from "../memberLabel";
import { ForestPlot } from "../result/ForestPlot";
import { Headline } from "../result/Headline";
import { MEASURES, formatNumber } from "../result/model";
import { Section } from "../shell/section";
import { between, changeWords } from "../shelf/history";
import { useRevisions } from "../shelf/revisions";
import type { ShelfState } from "../shelf/useShelf";
import { CELLS, changed, columnOf, rowsIn, shared, type Column, type Side } from "./model";

export type CompareViewProps = {
  /** Two or three results, oldest first. */
  sides: readonly Side[];
  name: (paperId: string) => string;
  onClose: () => void;
};

/** Each later result against the first: what differs between their revisions. */
const differs = (sides: readonly Side[], name: CompareViewProps["name"]) =>
  sides.slice(1).map((side) => {
    const changes = between(sides[0]!.revision, side.revision);
    return `Result ${side.number} against Result ${sides[0]!.number}: ${changes ? changeWords(changes, name) : "reading their revisions…"}`;
  });

type TableRow = { id: string; result: string; column: Column };

/** Results side by side: what differs between their revisions, a column each,
 *  stacked where the comparison is too narrow for them side by side, with its
 *  headline and a forest plot on one scale and one row order, and a table of
 *  their figures with what changed from the first in bold. */
export function CompareView({ sides, name, onClose }: CompareViewProps) {
  const columns = sides.map((side) => columnOf(side, name));
  const { order, mixed, scale } = shared(columns);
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
    <div className="border-t border-(--mc-hairline) pt-6">
      <Section title="Comparison">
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
          <div className="grid gap-6 @xl:grid-cols-(--columns)" style={{ "--columns": `repeat(${columns.length}, minmax(0, 1fr))` } as CSSProperties}>
            {columns.map((column) => (
              <div key={column.side.analysis.id} className="flex min-w-0 flex-col gap-3">
                <p className="text-sm font-semibold">{column.title}</p>
                {column.headlineOf && <p className="text-sm">{column.headlineOf}</p>}
                {column.headline ? (
                  <Headline size={32} countKey={column.side.analysis.id} measure={MEASURES[column.measure].name} {...column.headline} />
                ) : (
                  <p className="text-[32px] leading-none font-semibold">Not poolable</p>
                )}
                {order.length > 0 && (
                  <ForestPlot
                    label={`Result ${column.side.number}'s forest plot`}
                    measure={MEASURES[column.measure].name}
                    rows={rowsIn(column, order, name)}
                    pooled={column.pooled}
                    scale={scale(column)}
                    order={order}
                    format={formatNumber}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <DataTable label="Compared figures" rows={rows} columns={table} rowKey={(row) => row.id} filterLabel="" />
      </Section>
    </div>
  );
}

/** The ticked results compared, each with the revision it ran from, its member and the papers' titles. */
const Compare = ({ topicId, shelf }: { topicId: string; shelf: ShelfState }) => {
  const analyses = shelf.comparing ?? [];
  const revision = useRevisions(topicId, analyses);
  const papers = useQuery(papersQuery(topicId));
  const users = useUsers();
  const titles = new Map((papers.data ?? []).map((paper) => [paper.id, paper.publication.title]));
  const sides: Side[] = analyses.map((analysis) => ({
    analysis,
    number: shelf.analyses.indexOf(analysis) + 1,
    revision: revision(analysis),
    member: memberLabel(users.data, analysis.userId).label,
  }));
  return <CompareView sides={sides} name={(paperId) => titles.get(paperId) ?? paperId} onClose={() => shelf.compare(false)} />;
};

export default Compare;
