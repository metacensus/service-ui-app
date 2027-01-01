import { Button, DataTable, type DataTableColumn, StatusLine } from "@metacensus/library-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { papersQuery, resolvedQuery } from "../data/queries";
import { hitKey, type ImportProgress, importRun, runLine } from "../import/data/hits";
import { useHitNames } from "../import/data/names";
import type { HitRow } from "../import/data/queries";
import type { Entries } from "../model/identifiers";

/** An entry's row: the paper it resolved to, held or not by the topic, or the reason it resolved to none. */
type Row = { key: string; entry: string; hit?: HitRow; error?: string };

/** A row that resolved to a paper the topic does not hold yet. */
const selectable = (row: Row) => row.hit !== undefined && !row.hit.paperId;

type IdentifierRowsProps = {
  topicId: string;
  entries: Entries;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
};

/**
 * Several identifiers resolved, a row each, and the chosen ones added to the
 * topic by `importRun`, as the PubMed search adds its hits.
 */
export function IdentifierRows({ topicId, entries, onBusy, onDone }: IdentifierRowsProps) {
  const queryClient = useQueryClient();
  const [looked, setLooked] = useState(0);
  const resolved = useQuery(resolvedQuery(entries, setLooked));
  const topicPapers = useQuery(papersQuery(topicId)).data;
  const [chosen, setChosen] = useState<string[]>();
  const [progress, setProgress] = useState<ImportProgress>();

  const rows: Row[] = (resolved.data ?? []).map(({ entry, publication, error }) => {
    if (!publication) return { key: `entry ${entry}`, entry, error };
    const paperId = topicPapers?.find((paper) => paper.publicationId === publication.id)?.id ?? "";
    const hit: HitRow = { publication, paperId };
    return { key: hitKey(hit), entry, hit };
  });
  const hits = rows.flatMap((row) => (row.hit ? [row.hit] : []));
  const name = useHitNames(topicId, hits);
  const label = (row: Row) => (row.hit ? name(row.hit) : row.entry);

  // Every paper the topic does not hold starts selected; what a run leaves is what failed.
  const open = rows.filter(selectable).map((row) => row.key);
  const selected = (chosen ?? open).filter((key) => open.includes(key));
  const importing = progress !== undefined && progress.done < progress.of;
  useEffect(() => {
    onBusy(importing);
    return () => onBusy(false);
  }, [importing, onBusy]);

  const addSelected = async () => {
    const run = hits.filter((hit) => selected.includes(hitKey(hit)));
    const { left } = await importRun(topicId, run, setProgress);
    setChosen(left);
    await queryClient.invalidateQueries({ queryKey: papersQuery(topicId).queryKey });
  };

  const columns = [
    {
      key: "paper",
      header: "Paper",
      value: label,
      render: (row) => {
        // A resolved row shows what was pasted, with whether the topic holds it.
        const note = row.error ?? (row.hit?.paperId ? `${row.entry} · In the topic` : row.entry);
        return (
          <span>
            {label(row)}
            {note && <span className={`block text-xs ${row.error ? "font-medium" : "text-muted-foreground"}`}>{note}</span>}
          </span>
        );
      },
    },
    { key: "title", header: "Title", value: (row) => row.hit?.publication.title ?? "" },
    { key: "journal", header: "Journal", value: (row) => row.hit?.publication.journal ?? "" },
    { key: "year", header: "Year", value: (row) => row.hit?.publication.published?.year ?? "" },
  ] satisfies DataTableColumn<Row>[];

  if (resolved.isPending)
    return <StatusLine state="busy">{`Looking up ${Math.min(looked + 1, entries.entries.length)} of ${entries.entries.length}…`}</StatusLine>;

  const failed = rows.filter((row) => row.error).length;
  return (
    <div className="grid gap-4">
      <StatusLine state={failed ? "failed" : "done"}>
        {`${rows.length - failed} of ${rows.length} identifiers resolved${failed ? `; ${failed} did not` : ""}.`}
      </StatusLine>
      <DataTable
        label="Identifiers"
        filterLabel="Filter identifiers"
        rows={rows}
        columns={columns}
        rowKey={(row) => row.key}
        selectable
        selected={selected}
        onSelectedChange={(keys) => setChosen(keys.map(String).filter((key) => open.includes(key)))}
      />
      <div className="grid gap-2">
        {progress && (
          <StatusLine state={importing ? "busy" : progress.failed ? "failed" : "done"}>{runLine(progress)}</StatusLine>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => void addSelected()}
            aria-busy={importing || undefined}
            disabled={selected.length === 0 || importing}
          >
            {selected.length > 0 ? `Add ${selected.length} selected` : "Add selected"}
          </Button>
          {progress && !importing && (
            <Button variant="text" onClick={onDone}>
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
