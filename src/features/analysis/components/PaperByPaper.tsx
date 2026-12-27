import "@/features/pdf-reader";
import { DataTable, SourceRef, counted, runEntityName, runFieldNames, type DataTableColumn, type RunTerms } from "@metacensus/library-ui";
import { ReadingLayout } from "@metacensus/library-ui/pdf";
import type { Question, Result, Run } from "@metacensus/library-api";
import { PaperLink } from "@/features/papers";
import { cellSubject, cellText, runEvidence, useRunTerms, usePaperPdf } from "@/features/extraction";
import { dataTableHref } from "@/features/reviewer-workspace/model/returnContext";
import { useRouterLink } from "@/lib/routerLink";
import type { FoundPaper } from "../hooks/useFindings";
import { usePlace } from "../hooks/usePlace";
import { withheldReason } from "../model/evidenceQuestion";
import { UNREAD_PAPER } from "../model/findings";
import { bandOf, cellOf, countsOf, type BandRow, type BandTable } from "../model/band";

function EntityTable({ table, paper, evidence, terms }: { table: BandTable; paper: FoundPaper; evidence: ReturnType<typeof runEvidence>; terms: RunTerms }) {
  const names = runFieldNames(table.entity, table.fields);
  const entity = runEntityName(table.entity);
  const columns: DataTableColumn<BandRow>[] = [
    ...(table.numbered ? [{ key: "#", header: "#", sortable: true, value: (r: BandRow) => r.position }] : []),
    ...(table.depth > 0 ? [{ key: "within", header: "Within", sortable: true, value: (r: BandRow) => r.within ?? "" }] : []),
    ...table.fields.map((field, i) => ({
      key: `field:${field}`,
      header: names[i],
      sortable: true,
      hidden: table.empty.includes(field),
      value: ({ row }: BandRow) => {
        const cell = cellOf(row, field);
        return cell ? cellText(cell, terms) : "";
      },
      render: ({ row }: BandRow) => {
        const cell = cellOf(row, field);
        return cell && cell.values.length > 0 ? (
          <SourceRef evidence={evidence} subject={cellSubject(row.key, field)}>
            {cellText(cell, terms)}
          </SourceRef>
        ) : null;
      },
    })),
  ];
  return (
    <div style={{ "--depth": table.depth } as React.CSSProperties} className="ml-[calc(var(--depth)*1rem)] sm:ml-[calc(var(--depth)*1.5rem)]">
      <DataTable
        label={`${entity} in ${paper.name}`}
        className="[&_.mc-source-ref]:min-w-6"
        filterLabel={`Filter ${entity}`}
        rows={table.rows}
        columns={columns}
        rowKey={(r) => r.row.key}
      />
    </div>
  );
}

/** The id of the findings a paper's count opens. */
const findingsId = (paperId: string) => `findings-${paperId.replace(/[^A-Za-z0-9_-]/g, "-")}`;

/** Mounted only while its row is open, so the paper's file list is read then. */
function PaperBand({ run, paper, result, terms }: { run: Run; paper: FoundPaper; result: Result; terms: RunTerms }) {
  const evidence = runEvidence({ ...paper, pdf: usePaperPdf(paper), terms });
  const { tables, stray } = bandOf(run, result, terms);
  return (
    <ReadingLayout evidence={evidence}>
      <div id={findingsId(paper.paperId)} className="flex w-full flex-col gap-4 [contain:inline-size]">
        {tables.map((table) => (
          <EntityTable key={table.entity} table={table} paper={paper} evidence={evidence} terms={terms} />
        ))}
        {stray > 0 && (
          <p className="text-sm text-muted-foreground">
            {stray === 1 ? "1 row belongs" : `${stray} rows belong`} to no entity of this run&rsquo;s schema.
          </p>
        )}
      </div>
    </ReadingLayout>
  );
}

type Props = { topicId: string; run: Run; papers: FoundPaper[]; withheld: ReadonlyMap<string, Question[]> };

export default function PaperByPaper({ topicId, run, papers, withheld }: Props) {
  const { terms } = useRunTerms(topicId, run);
  const [place, setPlace] = usePlace();
  const link = useRouterLink();
  const dataPath = (paperId: string) => {
    return link(dataTableHref(`/topics/${topicId}/topic-review`, { open: [paperId], paper: paperId }, run.id));
  };
  const noRead = (p: FoundPaper) => withheld.has(p.paperId) || !!p.unread;
  const counts = (p: FoundPaper) => (noRead(p) || !p.result ? undefined : countsOf(p.result));

  /** A count that opens the paper's findings, which list the records and values it counts; a paper with none to open, or none read, says so. */
  const countButton = (p: FoundPaper, n: number | undefined, one: string, many: string) => {
    if (n === undefined) return <span className="text-muted-foreground">Not read</span>;
    if (n === 0) return counted(n, one, many);
    const open = place.found.includes(p.paperId);
    return (
      <button
        type="button"
        className="underline"
        aria-expanded={open}
        aria-controls={open ? findingsId(p.paperId) : undefined}
        onClick={() => void setPlace({ found: open ? place.found.filter((id) => id !== p.paperId) : [...place.found, p.paperId] })}
      >
        {counted(n, one, many)}
      </button>
    );
  };

  const columns: DataTableColumn<FoundPaper>[] = [
    {
      key: "paper",
      header: "Paper",
      sortable: true,
      value: (p) => p.name,
      render: (p) => {
        const hold = withheld.get(p.paperId);
        return (
          <span className="flex flex-col gap-1">
            <PaperLink topicId={topicId} paperId={p.paperId} />
            {(hold || p.unread) && (
              <span className="text-sm text-muted-foreground">{hold ? withheldReason(hold) : UNREAD_PAPER[p.unread!]}</span>
            )}
          </span>
        );
      },
    },
    {
      key: "rows",
      header: "Records",
      sortable: true,
      value: (p) => counts(p)?.rows ?? 0,
      render: (p) => countButton(p, counts(p)?.rows, "record", "records"),
    },
    {
      key: "values",
      description: "A cell holding a value counts once, however many values it lists.",
      header: "Answers found",
      sortable: true,
      value: (p) => counts(p)?.values ?? 0,
      render: (p) => countButton(p, counts(p)?.values, "answer", "answers"),
    },
    {
      key: "data",
      header: "Data",
      render: (p) => {
        if (withheld.has(p.paperId)) return null;
        const to = dataPath(p.paperId);
        return (
          <a href={to.href} {...to.linkProps} aria-label={`Open ${p.name} in Data`}>
            Data ›
          </a>
        );
      },
    },
  ];

  return (
    <DataTable
      label="Papers in the run"
      filterLabel="Filter papers"
      rows={papers}
      columns={columns}
      rowKey={(p) => p.paperId}
      detail={(p) => (!noRead(p) && p.result && p.result.rows.length > 0 ? <PaperBand run={run} paper={p} result={p.result} terms={terms} /> : null)}
      detailLabel={(p) => `Show findings for ${p.name}`}
      expanded={place.found}
      onExpandedChange={(keys) => void setPlace({ found: keys.map(String) })}
    />
  );
}
