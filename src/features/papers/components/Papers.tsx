import { isMember, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/queries";
import { useProps } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { formatDate } from "@/lib/date";
import { useRouterLink } from "@/lib/routerLink";
import { questionOf } from "@/lib/topicQuestion";
import {
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorState,
  LoadingState,
  publicationDateText,
  Tabs,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { pagesOf } from "@/features/topic-dashboard/model/pages";
import { type PaperRow, papersQuery, screeningQuery } from "../data/queries";
import { useTopicPapers } from "../data/names";
import { useWaitingPapers } from "../data/queue";
import { ImportPapers } from "../import";
import { identifiersLine } from "../model/publication";
import { byPaper, latestScreening, outcomeOf, proposalLine } from "../model/screening";
import { type PapersView, viewShown } from "../model/view";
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

/**
 * A topic's papers in two views: its papers, and a PubMed search that adds to
 * them. `view` is the address's; without it a member opens on the search when
 * the topic has no papers and on its papers otherwise.
 */
export function Papers({ topicId, view }: { topicId: string; view?: PapersView }) {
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
  const navigate = useNavigate();
  const link = useRouterLink();
  const [adding, setAdding] = useState(false);
  const { waiting } = useWaitingPapers(topicId);
  const question = questionOf(useProps(topicId).data ?? [])?.content.description;
  const opened = viewShown(view, member, papers.data?.length, papers.isError);
  // The view a member first lands on holds while the page is open, so an import into an empty topic stays on its summary.
  const [landed, setLanded] = useState<PapersView>();
  if (opened && !landed && !view) setLanded(opened);
  const shown = view || !member ? opened : (landed ?? opened);
  const here = pagesOf(topicId).papers;

  // Screening the papers that wait is the page's one primary action while any wait.
  const addButton = (
    <Button variant={waiting.length > 0 ? "secondary" : "primary"} onClick={() => setAdding(true)}>
      Add by DOI or PMID
    </Button>
  );

  return (
    <div className="mt-6 grid grid-cols-1 gap-4">
      {member && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <Tabs
            label="Papers views"
            className="min-w-0 flex-1"
            links={[
              { label: papers.data ? `Papers · ${papers.data.length}` : "Papers", view: "papers" as const },
              { label: "Search PubMed", view: "search" as const },
            ].map(({ label, view: to }) => ({ label, current: shown === to, ...link(here, { view: to }) }))}
          />
          <div className="flex flex-wrap justify-end gap-2">
            {waiting.length > 0 && (
              <ScreenLink topicId={topicId} paperId={waiting[0].id} variant="primary" queue>
                {`Screen ${waiting.length} ${waiting.length === 1 ? "paper" : "papers"} waiting on you`}
              </ScreenLink>
            )}
            {addButton}
          </div>
        </div>
      )}

      {shown === "search" ? (
        <div className="grid grid-cols-1 gap-4">
          {question && (
            <p className="truncate text-sm text-muted-foreground" title={question}>
              Question: {question}
            </p>
          )}
          <ImportPapers topicId={topicId} />
        </div>
      ) : (
        <LoadingState label="Loading papers" loading={shown === undefined || papers.isPending || papers.isFetching}>
          {shown !== undefined && !papers.isPending &&
            (papers.isError ? (
              <ErrorState onRetry={() => papers.refetch()}>
                Could not load this topic&apos;s papers: {papers.error.message}
              </ErrorState>
            ) : papers.data.length === 0 ? (
              <EmptyState title="No papers yet">
                {member ? "Search PubMed for papers, or add one by its DOI or PMID." : "The topic's members add its papers."}
              </EmptyState>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">Search papers.</p>
                <DataTable
                  label="Papers"
                  filterLabel="Search papers"
                  rows={papers.data}
                  columns={columns(topicId, name, state, line, (row) => void navigate({ to: papersPath(topicId), search: (prev) => ({ ...prev, paper: row.id }), resetScroll: false }))}
                  rowKey={(row) => row.id}
                  defaultSort={{ column: "added", direction: "descending" }}
                />
              </div>
            ))}
        </LoadingState>
      )}

      <AddPaperDialog
        open={adding}
        onClose={() => setAdding(false)}
        topicId={topicId}
        topicName={topic.data?.name}
      />
    </div>
  );
}
