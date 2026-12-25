import { BulkImportPapers } from "@/components/forms/CreateProtocol/BulkImportPapers";
import { isMember, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { formatDate } from "@/lib/date";
import {
  Button,
  DataTable,
  type DataTableColumn,
  Drawer,
  EmptyState,
  ErrorState,
  LoadingState,
  publicationDateText,
} from "@metacensus/library-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { type PaperRow, papersQuery } from "../data/papers";
import { useTopicPapers } from "../data/names";
import { screeningQuery } from "../data/screening";
import { authorsLine, identifiersLine } from "../model/publication";
import { byPaper, latestScreening, outcomeOf, proposalLine } from "../model/screening";
import { AddPaperDialog } from "./AddPaper";
import { PaperLink, paperPath } from "./PaperLink";
import { Screening } from "./Screening";

/** `state` and `line` are empty until the screening loads. */
const columns = (
  topicId: string,
  name: (paperId: string) => string,
  state: (row: PaperRow) => string,
  line: (row: PaperRow) => string,
  screen: ((row: PaperRow) => void) | undefined
): DataTableColumn<PaperRow>[] => [
  {
    key: "paper",
    header: "Paper",
    value: (row) => name(row.id),
    render: (row) => <PaperLink topicId={topicId} paperId={row.id} />,
    sortable: true,
  },
  { key: "authors", header: "Authors", value: (row) => authorsLine(row.publication.authors) },
  { key: "journal", header: "Journal", value: (row) => row.publication.journal, sortable: true },
  { key: "published", header: "Published", value: (row) => publicationDateText(row.publication.published) ?? "" },
  { key: "identifiers", header: "Identifiers", value: (row) => identifiersLine(row.publication.identifiers) },
  {
    key: "screening",
    header: "Screening",
    value: state,
    render: line,
    facet: true,
  },
  {
    key: "added",
    header: "Added",
    value: (row) => row.recorded ?? "",
    render: (row) => (row.recorded ? formatDate(row.recorded) : ""),
    sortable: true,
  },
  ...(screen
    ? [
        {
          key: "screen",
          header: "Screen",
          value: () => "",
          render: (row: PaperRow) => (
            <Button variant="text" onClick={() => screen(row)} aria-label={`Screen ${name(row.id)}`}>
              Screen
            </Button>
          ),
        },
      ]
    : []),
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
  const [screened, setScreened] = useState<PaperRow>();

  const addButton = <Button onClick={() => setAdding(true)}>Add paper</Button>;

  return (
    <div className="mt-6 grid grid-cols-1 gap-4">
      {member && (
        <div className="flex flex-wrap justify-end gap-2">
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
            columns={columns(topicId, name, state, line, member ? setScreened : undefined)}
            rowKey={(row) => row.id}
            defaultSort={{ column: "added", direction: "descending" }}
            onOpen={(row) => void navigate({ to: paperPath(topicId, row.id) })}
          />
        </div>
      )}

      <AddPaperDialog
        open={adding}
        onClose={() => setAdding(false)}
        topicId={topicId}
        topicName={topic.data?.name}
      />
      <Drawer
        open={screened !== undefined}
        onClose={() => setScreened(undefined)}
        side="end"
        title={screened ? `Screen ${name(screened.id)}` : "Screen"}
        className="w-[min(40rem,calc(100vw-3rem))]"
      >
        {screened && <Screening topicId={topicId} paper={screened} />}
      </Drawer>
      <Drawer
        open={importing}
        onClose={() => setImporting(false)}
        side="end"
        title="Import from PubMed"
        className="w-[min(64rem,calc(100vw-3rem))]"
      >
        {importing && (
          <BulkImportPapers
            topicId={topicId}
            onSuccess={() => void queryClient.invalidateQueries({ queryKey: papersQuery(topicId).queryKey })}
            onShowPapers={() => setImporting(false)}
          />
        )}
      </Drawer>
    </div>
  );
}
