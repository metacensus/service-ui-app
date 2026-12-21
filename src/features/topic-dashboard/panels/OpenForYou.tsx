import { AskToJoin, isMember, useTopicMembers } from "@/features/members";
import { papersQuery, PaperLink, screeningQuery } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery, useProps } from "@/hooks/useProps";
import { useRouterLink } from "@/lib/routerLink";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useExtraction } from "../data/reads";
import { openLines, type OpenLine } from "../model/open";

/** A line's count and unit open the entries it counts; its page's name leads to where they are done. */
const Line = ({ topicId, line }: { topicId: string; line: OpenLine }) => {
  const routerLink = useRouterLink();
  const page = routerLink(line.to);
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer">
            <span className="text-lg font-semibold tabular-nums">
              {line.count}
            </span>{" "}
            {line.unit}
          </summary>
          <ul className="mt-1 flex flex-col gap-1 pl-4 text-sm [overflow-wrap:anywhere]">
            {line.entries.map((entry) => {
              const link = routerLink(entry.to);
              return (
                <li key={entry.key}>
                  {entry.paperId ? (
                    <>
                      {entry.label}{" "}
                      <PaperLink
                        topicId={topicId}
                        paperId={entry.paperId}
                        href={entry.to}
                      />
                    </>
                  ) : (
                    <a href={link.href} {...link.linkProps}>
                      {entry.label}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
        <a href={page.href} {...page.linkProps} className="text-sm">
          Open {line.page}
        </a>
      </div>
    </li>
  );
};

/** What waits on the reader in this topic, each count leading to the page where it is done. */
const OpenForYou = ({ topicId }: { topicId: string }) => {
  const self = useSelf();
  const userId = self.data?.id;
  const members = useTopicMembers(topicId);
  const props = useProps(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const myVotes = useQuery({
    ...topicVotesQuery(topicId, userId),
    enabled: userId !== undefined,
  });
  const review = useExtraction(topicId);

  const title = "Open for you";
  const reads = [self, members, props, papers, screening, myVotes];
  const retry = () =>
    void Promise.all(
      reads.filter((read) => read.isError).map((read) => read.refetch()),
    );
  if (self.isError || members.isError)
    return (
      <Card title={title} level={2}>
        <ErrorState onRetry={retry}>
          Could not load what is open for you.
        </ErrorState>
      </Card>
    );
  if (self.isPending || members.isPending)
    return (
      <Card title={title} level={2}>
        <LoadingState label="Loading what is open for you" />
      </Card>
    );

  if (userId === undefined || !isMember(members.data ?? [], userId))
    return (
      <Card title={title} level={2}>
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            Only the topic&apos;s members vote on its statements and papers.
          </p>
          <AskToJoin topicId={topicId} />
        </div>
      </Card>
    );

  if (reads.some((read) => read.isError))
    return (
      <Card title={title} level={2}>
        <ErrorState onRetry={retry}>
          Could not load what is open for you.
        </ErrorState>
      </Card>
    );
  if (
    reads.some((read) => read.isPending) ||
    !props.data ||
    !papers.data ||
    !screening.data ||
    !myVotes.data
  )
    return (
      <Card title={title} level={2}>
        <LoadingState label="Loading what is open for you" />
      </Card>
    );

  const lines = openLines(topicId, {
    props: props.data,
    myVotes: myVotes.data,
    papers: papers.data,
    screening: screening.data,
    review: review.summary,
  });
  const settled = !review.isPending && !review.isError;
  return (
    <Card title={title} level={2}>
      <div className="flex flex-col gap-3">
        {lines.length > 0 && (
          <ul className="flex flex-col gap-3">
            {lines.map((line) => (
              <Line key={line.key} topicId={topicId} line={line} />
            ))}
          </ul>
        )}
        {review.isPending && <LoadingState label="Loading the review items" />}
        {review.isError && (
          <ErrorState onRetry={() => void review.refetch()}>
            Could not check the extraction for items to review.
          </ErrorState>
        )}
        {lines.length === 0 && settled && (
          <EmptyState title="Nothing waits on you.">
            New proposals and review items appear here as they are made.
          </EmptyState>
        )}
      </div>
    </Card>
  );
};

export default OpenForYou;
