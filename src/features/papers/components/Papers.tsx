import { BulkImportPapers } from "@/components/forms/CreateProtocol/BulkImportPapers";
import { isMember, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/queries";
import { useTopic } from "@/hooks/useTopics";
import { formatDate } from "@/lib/date";
import {
  Button,
  DataTable,
  type DataTableColumn,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  publicationDateText,
} from "@metacensus/library-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { type PaperRow, papersQuery, screeningQuery } from "../data/queries";
import { useTopicPapers } from "../data/names";
import { useWaitingPapers } from "../data/queue";
import { identifiersLine } from "../model/publication";
import { byPaper, latestScreening, outcomeOf, proposalLine } from "../model/screening";
import { AddPaperDialog } from "./AddPaper";
import { PaperLink, papersPath, ScreenLink } from "./PaperLink";

/** `state` and `line` are empty until the screening loads. */
const columns = (
  topicId: string,
  name: (paperId: string) => string,
  state: (row: PaperRow) => string,
  line: (row: PaperRow) => string,
  screen: (row: PaperRow) => void
): DataTableColumn<PaperRow>[] => [
  {
    key: "paper",
    header: "Paper",
    // The search finds a year, a surname or a title word; the sort is the name's, year first.
    value: (row) => `${name(row.id)} ${row.publication.title}`,
    sortValue: (row) => name(row.id),
    render: (row) => <PaperLink topicId={topicId} paperId={row.id} />,
    sortable: true,
  },
  {
    key: "screening",
    header: "Screening",
    value: state,
    render: (row) => (
      // The name holds the visible counts, as a name must, and starts with what the button does.
      <Button variant="text" aria-label={`Screen ${name(row.id)}${line(row) ? `: ${line(row)}` : ""}`} onClick={() => screen(row)}>
        {line(row) || "Screen"}
      </Button>
    ),
    facet: true,
  },
  {
    key: "added",
    header: "Added",
    value: (row) => row.recorded ?? "",
    render: (row) => (row.recorded ? formatDate(row.recorded) : ""),
    sortable: true,
  },
  { key: "title", header: "Title", value: (row) => row.publication.title, hidden: true },
  { key: "journal", header: "Journal", value: (row) => row.publication.journal, sortable: true, hidden: true },
  {
    key: "published",
    header: "Published",
    value: (row) => publicationDateText(row.publication.published) ?? "",
    hidden: true,
  },
  { key: "identifiers", header: "Identifiers", value: (row) => identifiersLine(row.publication.identifiers), hidden: true },
];

/** A topic's papers: listed, opened, added one by DOI or PMID, or imported from PubMed. */
export function Papers({ topicId }: { topicId: string }) {
  const papers = useQuery(papersQuery(topicId));
  const { name } = useTopicPapers(topicId);
  const screening = useQuery(screeningQuery(topicId));
  const votes = useQuery(topicVotesQuery(topicId));
  const propsOf = byPaper(screening.data ?? []);
  const latest = (row: PaperRow) => latestScreening(propsOf.get(row.id) ?? []);
  const topic = useTopic(topicId);
  const members = useTopicMembers(topicId);
  // The majority needs the votes and the members; until both answer, the column says only what is proposed.
  const outcome = (row: PaperRow) => {
    const prop = latest(row);
    return !prop ? outcomeOf(undefined, [], []) : votes.data && members.data ? outcomeOf(prop, votes.data, members.data) : undefined;
  };
  const state = (row: PaperRow) => (screening.data ? (outcome(row)?.state ?? proposalLine(latest(row))) : "");
  const line = (row: PaperRow) => (screening.data ? (outcome(row)?.line ?? proposalLine(latest(row))) : "");
  const self = useSelf().data?.id;
  // Unknown until both reads answer; a failed member read offers no member controls.
  const member = members.isError ? false : members.data && self ? isMember(members.data, self) : undefined;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const { waiting } = useWaitingPapers(topicId);

  // Screening the papers that wait is the page's one primary action while any wait.
  const addButton = (
    <Button variant={waiting.length > 0 ? "secondary" : "primary"} onClick={() => setAdding(true)}>
      Add paper
    </Button>
  );

  return (
    <div className="mt-6 grid grid-cols-1 gap-4">
      {member && (
        <div className="flex flex-wrap justify-end gap-2">
          {waiting.length > 0 && (
            <ScreenLink topicId={topicId} paperId={waiting[0].id} variant="primary" queue>
              {`Screen ${waiting.length} ${waiting.length === 1 ? "paper" : "papers"} waiting on you`}
            </ScreenLink>
          )}
          <Button variant="secondary" onClick={() => setImporting(true)}>
            Import from PubMed
          </Button>
          {addButton}
        </div>
      )}

      {papers.isPending || member === undefined ? (
        <LoadingState label="Loading papers" />
      ) : papers.isError ? (
        <ErrorState onRetry={() => papers.refetch()}>
          Could not load this topic&apos;s papers: {papers.error.message}
        </ErrorState>
      ) : papers.data.length === 0 ? (
        <EmptyState title="No papers yet" action={member ? addButton : undefined}>
          {member ? "Add a paper by its DOI or PMID, or import papers from PubMed." : "The topic's members add its papers."}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Search papers.</p>
          <DataTable
            label="Papers"
            filterLabel="Search papers"
            rows={papers.data}
            columns={columns(topicId, name, state, line, (row) => void navigate({ to: papersPath(topicId), search: { paper: row.id }, resetScroll: false }))}
            rowKey={(row) => row.id}
            defaultSort={{ column: "added", direction: "descending" }}
          />
        </div>
      )}

      <AddPaperDialog
        open={adding}
        onClose={() => setAdding(false)}
        topicId={topicId}
        topicName={topic.data?.name}
      />
      <Dialog
        side="end"
        open={importing}
        onClose={() => setImporting(false)}
        title="Import from PubMed"
        size="large"
      >
        {importing && (
          <BulkImportPapers
            topicId={topicId}
            onSuccess={() => void queryClient.invalidateQueries({ queryKey: papersQuery(topicId).queryKey })}
            onShowPapers={() => setImporting(false)}
          />
        )}
      </Dialog>
    </div>
  );
}
