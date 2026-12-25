import { taggedName } from "@/lib/accountTag";
import { formatDate } from "@/lib/date";
import { useTopicVotes } from "@/hooks/useProps";
import { Vote_Position } from "@metacensus/library-api";
import { Button, DataTable, ErrorState, PlusIcon, type DataTableColumn, SignedRecordMark } from "@metacensus/library-ui";
import { useState } from "react";
import { AdmissionVoteDialog, positionLabel } from "./AdmissionVoteDialog";
import { admissionCandidates, type Admission } from "./admissions";
import { useAdmissions, useContributors, useUsers } from "./hooks";
import { ProposeAdmissionDialog } from "./ProposeAdmissionDialog";
import { memberName, type Contributor, type TopicMember } from "./queries";

const day = (iso: string | undefined) => (iso ? formatDate(iso) : "");

const contributorColumns: DataTableColumn<Contributor & TopicMember>[] = [
  // Sorted and searched by the self-chosen name, shown with its tag.
  { key: "name", header: "Name", value: (person) => person.user?.name || person.id, render: memberName, sortable: true },
  {
    key: "member",
    header: "Member",
    value: (person) => (person.member ? "Member" : "Not a member"),
    sortable: true,
  },
  {
    key: "joined",
    header: "Joined",
    value: (member) => member.joined ?? "",
    render: (member) => day(member.joined),
    sortable: true,
  },
];

/** A topic's contributors, and the admissions its members vote on. */
export function MembersPage({ topicId }: { topicId: string }) {
  const { contributors, isPending, isError, refetch } = useContributors(topicId);

  return (
    <div className="mt-6 flex w-full flex-col gap-8">
      {isError && !contributors ? (
        <ErrorState onRetry={() => void refetch()}>The contributors did not load.</ErrorState>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Search contributors.</p>
          <DataTable
            label="Contributors"
            filterLabel="Search contributors"
            rows={contributors ?? []}
            columns={contributorColumns}
            rowKey={(person) => person.id}
            // "Member" sorts before "Not a member", so members come first.
            defaultSort={{ column: "member", direction: "ascending" }}
            loading={isPending}
            empty="No one has proposed or voted on this topic yet."
          />
        </div>
      )}
      <Admissions topicId={topicId} />
    </div>
  );
}

function Admissions({ topicId }: { topicId: string }) {
  const { pending, members, isPending, isError, refetch, self, standing } = useAdmissions(topicId);
  const votes = useTopicVotes(topicId);
  const users = useUsers();
  const [proposing, setProposing] = useState(false);
  const [voting, setVoting] = useState<Admission>();
  const isMember = standing === "member";

  const names = new Map((users.data ?? []).map((user) => [user.id, user.name]));
  const nameOf = (userId: string | undefined) => (userId ? taggedName(names.get(userId) ?? "", userId) : "");
  const votesOf = (admission: Admission) => (votes.data ?? []).filter((vote) => vote.content?.propId === admission.id);
  const mineOf = (admission: Admission) => votesOf(admission).find((vote) => vote.content?.userId === self);
  const tally = (admission: Admission, position: Vote_Position) =>
    votesOf(admission).filter((vote) => vote.content?.position === position).length;
  const candidates =
    users.data && members && pending ? admissionCandidates(users.data, members, pending) : undefined;

  const columns: DataTableColumn<Admission>[] = [
    { key: "name", header: "Person", value: (a) => nameOf(a.content.target.userId), sortable: true },
    { key: "reason", header: "Why", value: (a) => a.content.description },
    {
      key: "author",
      header: "Proposed by",
      value: (a) => nameOf(a.authorId),
      render: (a) => (
        <>
          {nameOf(a.authorId)}
          <SignedRecordMark record={a} readAs="metacensus.v1.Prop" signer={nameOf(a.authorId)} className="ms-1.5" />
        </>
      ),
      sortable: true,
    },
    {
      key: "proposed",
      header: "Proposed",
      value: (a) => a.recorded ?? "",
      render: (a) => day(a.recorded),
      sortable: true,
    },
    {
      key: "votes",
      header: "Votes",
      value: (a) => tally(a, Vote_Position.For) - tally(a, Vote_Position.Against),
      render: (a) =>
        votes.data
          ? `${tally(a, Vote_Position.For)} for, ${tally(a, Vote_Position.Against)} against`
          : votes.isError
            ? "Votes did not load"
            : "",
    },
    ...(isMember
      ? [
          {
            key: "vote",
            header: "Your vote",
            value: (a: Admission) => positionLabel(mineOf(a)?.content?.position) ?? "",
            render: (a: Admission) => (
              <Button variant="text" onClick={() => setVoting(a)}>
                {positionLabel(mineOf(a)?.content?.position) ?? "Vote"}
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <section className="flex flex-col gap-4" aria-labelledby="pending-admissions">
      <div className="flex items-center justify-between gap-4">
        <h2 id="pending-admissions" className="text-xl font-bold">
          Pending admissions
        </h2>
        {isMember && (
          <Button onClick={() => setProposing(true)} disabled={!candidates}>
            <PlusIcon /> Propose an admission
          </Button>
        )}
      </div>
      {isError ? (
        <ErrorState onRetry={refetch}>The pending admissions did not load.</ErrorState>
      ) : (
        <DataTable
          label="Pending admissions"
          filterLabel="Filter admissions"
          rows={pending ?? []}
          columns={columns}
          rowKey={(a) => a.id}
          defaultSort={{ column: "proposed", direction: "descending" }}
          loading={isPending}
          empty="No admission is waiting on a vote."
        />
      )}
      {isMember && candidates && (
        <ProposeAdmissionDialog
          open={proposing}
          onClose={() => setProposing(false)}
          topicId={topicId}
          candidates={candidates}
        />
      )}
      {voting && self && (
        <AdmissionVoteDialog
          open
          onClose={() => setVoting(undefined)}
          topicId={topicId}
          admission={voting}
          name={nameOf(voting.content.target.userId)}
          self={self}
          mine={mineOf(voting)}
          user={users.data?.find((user) => user.id === voting.content.target.userId)}
          proposer={nameOf(voting.authorId)}
          votes={votes.data ?? []}
          members={members ?? []}
        />
      )}
    </section>
  );
}
