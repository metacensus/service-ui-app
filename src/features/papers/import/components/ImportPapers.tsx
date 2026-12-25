import {
  Button,
  Card,
  DataTable,
  type DataTableColumn,
  Field,
  Input,
  Label,
  paperNamer,
  type PaperRefPaper,
  publicationDateText,
  SegmentedControl,
  Select,
  StatusLine,
  Textarea,
  useToast,
} from "@metacensus/library-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useMemo, useState } from "react";
import { pagesOf } from "@/features/topic-dashboard/model/pages";
import { useRouterLink } from "@/lib/routerLink";
import { papersQuery } from "../../data/papers";
import { publicationsOf } from "../../model/names";
import { authorsLine, identifiersLine } from "../../model/publication";
import { type HitRow, hitKey, hitsQuery, hitsSummary, type ImportProgress, importRun } from "../data/hits";
import {
  dateClause,
  type Field as TermField,
  FIELDS,
  fieldClause,
  joinClause,
  type Operator,
  OPERATORS,
} from "../model/term";

/** PubMed takes a term of at most 2000 bytes. */
const MAX_TERM = 2000;

const paperOfHit = (hit: HitRow, at: number): PaperRefPaper => ({
  ...hit.publication,
  id: hit.publication.id || hitKey(hit) || `hit ${at}`,
});

const columns = (name: (hit: HitRow) => string, open: (hit: HitRow) => void) =>
  [
    {
      key: "paper",
      header: "Paper",
      value: name,
      render: (hit) => (
        <span>
          {name(hit)}
          {hit.paperId && (
            <span className="block text-xs text-muted-foreground">
              Already in topic
            </span>
          )}
        </span>
      ),
    },
    {
      key: "authors",
      header: "Authors",
      value: (hit) => authorsLine(hit.publication.authors),
    },
    {
      key: "journal",
      header: "Journal",
      value: (hit) => hit.publication.journal,
      sortable: true,
    },
    {
      key: "published",
      header: "Published",
      value: (hit) => publicationDateText(hit.publication.published) ?? "",
    },
    {
      key: "identifiers",
      header: "Identifiers",
      value: (hit) => identifiersLine(hit.publication.identifiers),
    },
    {
      key: "abstract",
      header: "Abstract",
      value: () => "",
      render: (hit) => (
        <Button
          variant="text"
          onClick={() => open(hit)}
          aria-label={`Abstract of ${name(hit)}`}
        >
          Read
        </Button>
      ),
    },
  ] satisfies DataTableColumn<HitRow>[];

/** What a finished run says: what the topic took, what it held, and what it did not, with the first failure. */
const runSummary = ({ of, added, already, error }: ImportProgress): string => {
  const notAdded = of - added - already;
  if (notAdded === 0) return `${of} of ${of} done.`;
  const held = already ? `, ${already} already in the topic` : "";
  return `${added} added${held}, ${notAdded} not added.${error ? ` ${error}` : ""}`;
};

type ImportPapersProps = {
  topicId: string;
  /** After an import adds at least one paper. */
  onSuccess?: () => void;
  /** When the run summary's link to the topic's papers is followed. */
  onShowPapers?: () => void;
};

/**
 * PubMed searched by a term the builder composes, or typed; the hits chosen
 * are added to the topic one after another.
 */
export function ImportPapers({ topicId, onSuccess, onShowPapers }: ImportPapersProps) {
  const papersLink = useRouterLink()(pagesOf(topicId).papers);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [field, setField] = useState<TermField>("all");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [operator, setOperator] = useState<Operator>("AND");
  const [term, setTerm] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [selected, setSelected] = useState<(string | number)[]>([]);
  const [opened, setOpened] = useState<HitRow>();
  const [progress, setProgress] = useState<ImportProgress>();

  const hits = useQuery(hitsQuery(topicId, submitted));
  const rows = hits.data?.rows ?? [];
  const searched = hits.data?.searched;
  const topicPapers = useQuery(papersQuery(topicId)).data;
  // The topic's publications lead, so a hit it already holds keeps the topic's name.
  const namer = useMemo(
    () => paperNamer([...publicationsOf(topicPapers ?? []), ...rows.map(paperOfHit)]),
    [topicPapers, rows],
  );
  const name = (hit: HitRow) => namer(paperOfHit(hit, rows.indexOf(hit)));
  const inTopic = new Set(rows.filter((hit) => hit.paperId).map(hitKey));
  const importing = progress !== undefined && progress.done < progress.of;
  const tooLong = new TextEncoder().encode(term).length > MAX_TERM;

  const add = (clause: string | null) => {
    if (clause) setTerm((before) => joinClause(before, operator, clause));
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    const next = term.trim();
    if (!next || tooLong) return;
    setSelected([]);
    setOpened(undefined);
    setProgress(undefined);
    setSubmitted(next);
  };

  /** Each chosen hit in order; the ones that fail stay selected, to try again. */
  const addSelected = async () => {
    const chosen = rows.filter((hit) => selected.includes(hitKey(hit)));
    const { progress: run, left } = await importRun(topicId, chosen, setProgress);
    const { added } = run;
    setSelected(left);
    await queryClient.invalidateQueries({
      queryKey: hitsQuery(topicId, submitted).queryKey,
    });
    if (left.length === 0) {
      const already = chosen.length - added;
      toast.show({
        title: added === 1 ? "1 paper added" : `${added} papers added`,
        body: already ? `${already} already in the topic.` : undefined,
        tone: "done",
      });
      if (added > 0) onSuccess?.();
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <form className="grid grid-cols-1 gap-4" onSubmit={search}>
        <SegmentedControl
          label="Join each clause with"
          options={OPERATORS.map((value) => ({ value, label: value }))}
          value={operator}
          onChange={setOperator}
        />
        <div className="flex flex-wrap items-end gap-2">
          <Field>
            <Label>Field</Label>
            <Select
              value={field}
              onChange={(event) => setField(event.target.value as TermField)}
            >
              {FIELDS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field className="min-w-48 flex-1">
            <Label>Words</Label>
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Button
            type="button"
            variant="secondary"
            disabled={!text.trim()}
            onClick={() => {
              add(fieldClause(field, text));
              setText("");
            }}
          >
            Add {operator}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field>
            <Label>Published from</Label>
            <Input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field>
            <Label>Published to</Label>
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          <Button
            type="button"
            variant="secondary"
            disabled={!from && !to}
            onClick={() => add(dateClause(from, to))}
          >
            Add dates {operator}
          </Button>
        </div>
        <Field
          error={
            tooLong
              ? `PubMed takes a term of at most ${MAX_TERM} bytes.`
              : undefined
          }
          description="Built from the clauses above, or written in PubMed's own syntax."
        >
          <Label>Search term</Label>
          <Textarea
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            rows={3}
          />
        </Field>
        <div>
          <Button
            type="submit"
            disabled={!term.trim() || tooLong || hits.isFetching}
          >
            Search PubMed
          </Button>
        </div>
      </form>

      {submitted && (
        <StatusLine
          state={hits.isFetching ? "busy" : hits.isError ? "failed" : "done"}
          fix={
            <Button variant="secondary" onClick={() => void hits.refetch()}>
              Try again
            </Button>
          }
        >
          {hits.isFetching
            ? "Searching PubMed…"
            : hits.isError
              ? `The search failed: ${hits.error.message}`
              : hitsSummary(rows.length, inTopic.size, searched)}
        </StatusLine>
      )}

      {hits.isSuccess && rows.length > 0 && (
        <>
          <DataTable
            label="PubMed hits"
            filterLabel="Filter hits"
            rows={rows}
            columns={columns(name, setOpened)}
            rowKey={hitKey}
            selectable
            selected={selected}
            onSelectedChange={(keys) =>
              setSelected(keys.filter((key) => !inTopic.has(String(key))))
            }
            onOpen={setOpened}
          />

          {opened && (
            <Card
              level={3}
              title={name(opened)}
              meta={[opened.publication.title, opened.publication.journal, publicationDateText(opened.publication.published)]
                .filter(Boolean)
                .join(" · ")}
              actions={
                <Button
                  variant="secondary"
                  onClick={() => setOpened(undefined)}
                >
                  Hide abstract
                </Button>
              }
            >
              <p className="whitespace-pre-line">
                {opened.publication.abstract ||
                  "PubMed holds no abstract for it."}
              </p>
            </Card>
          )}

          <div className="grid gap-2">
            {progress && (
              <StatusLine
                state={importing ? "busy" : progress.failed ? "failed" : "done"}
              >
                {importing ? `Adding ${progress.done + 1} of ${progress.of}…` : runSummary(progress)}
              </StatusLine>
            )}
            {progress && !importing && progress.added > 0 && (
              <div>
                <Button
                  variant="secondary"
                  href={papersLink.href}
                  onClick={(event) => {
                    papersLink.linkProps.onClick?.(event);
                    onShowPapers?.();
                  }}
                >
                  Show the topic&apos;s papers
                </Button>
              </div>
            )}
            <div>
              <Button
                onClick={() => void addSelected()}
                aria-busy={importing || undefined}
                disabled={selected.length === 0 || importing}
              >
                {selected.length > 0
                  ? `Add ${selected.length} selected`
                  : "Add selected"}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
