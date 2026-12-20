import AsyncSection from "@/components/shared/AsyncSection";
import { PaperLink, type PaperRow } from "@/features/papers";
import { isMember } from "@/features/members";
import { useRouterLink } from "@/lib/routerLink";
import { Card, EmptyState, EntityRef, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { Member, PropSigned, UserRecord, VoteSigned } from "@metacensus/library-api";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Extraction } from "../data/reads";
import { actionItems, type ActionGroup } from "../model";

type ActionItemsProps = {
  topicId: string;
  selfQuery: UseQueryResult<UserRecord, Error>;
  membersQuery: UseQueryResult<Member[], Error>;
  propsQuery: UseQueryResult<PropSigned[], Error>;
  myVotesQuery: UseQueryResult<VoteSigned[], Error>;
  papersQuery: UseQueryResult<PaperRow[], Error>;
  screeningQuery: UseQueryResult<PropSigned[], Error>;
  /** The latest run's review progress: its summary is null with no run, or until it is read. */
  extraction: Pick<Extraction, "summary" | "isPending" | "isError" | "refetch">;
};

const Groups = ({ topicId, groups }: { topicId: string; groups: ActionGroup[] }) => {
  const routerLink = useRouterLink();

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <section key={group.category} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">
            {group.category} ({group.items.length})
          </h3>
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => (
              <li key={item.id}>
                {item.paperId ? (
                  <>
                    {item.label} <PaperLink topicId={topicId} paperId={item.paperId} href={item.to} />
                  </>
                ) : (
                  <EntityRef kind={item.kind} {...routerLink(item.to)}>
                    {item.label}
                  </EntityRef>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

/** What the user can act on in this topic, listed in place. */
const ActionItems = ({ topicId, selfQuery, membersQuery, propsQuery, myVotesQuery, papersQuery, screeningQuery, extraction }: ActionItemsProps) => {
  const loading = <LoadingState label="Loading your action items" />;
  const failed = (query: { refetch: () => unknown }) => (
    <ErrorState onRetry={() => void query.refetch()}>Could not load your action items.</ErrorState>
  );
  const ready = { isEmpty: () => false, empty: null, loading };

  // The votes read waits on the user's id, so the self read's state comes first.
  return (
    <Card title="Action items" level={2}>
      <AsyncSection query={selfQuery} {...ready} error={failed(selfQuery)}>
        {(self) => (
          <AsyncSection query={membersQuery} {...ready} error={failed(membersQuery)}>
            {(members) =>
              !isMember(members, self.id) ? (
                <p className="text-sm text-muted-foreground">Only the topic&apos;s members vote on its statements and papers.</p>
              ) : (
                <AsyncSection query={propsQuery} {...ready} error={failed(propsQuery)}>
                  {(props) => (
                    <AsyncSection query={myVotesQuery} {...ready} error={failed(myVotesQuery)}>
                      {(myVotes) => (
                        <AsyncSection query={papersQuery} {...ready} error={failed(papersQuery)}>
                          {(papers) => {
                            const groups = (screening: PropSigned[]) =>
                              actionItems(topicId, props, myVotes, papers, screening, extraction.summary);
                            return (
                              <AsyncSection
                                query={screeningQuery}
                                // Nothing is caught up until the review counts are read too.
                                isEmpty={(screening) => groups(screening).length === 0 && !extraction.isPending && !extraction.isError}
                                empty={<EmptyState title="You're all caught up">No actions need your attention right now.</EmptyState>}
                                loading={loading}
                                error={failed(screeningQuery)}
                              >
                                {(screening) => {
                                  const listed = groups(screening);
                                  return (
                                    <>
                                      {listed.length > 0 && <Groups topicId={topicId} groups={listed} />}
                                      {extraction.isPending && listed.length === 0 && loading}
                                      {extraction.isError && (
                                        <ErrorState onRetry={() => void extraction.refetch()}>Could not check the extraction for items to review.</ErrorState>
                                      )}
                                    </>
                                  );
                                }}
                              </AsyncSection>
                            );
                          }}
                        </AsyncSection>
                      )}
                    </AsyncSection>
                  )}
                </AsyncSection>
              )
            }
          </AsyncSection>
        )}
      </AsyncSection>
    </Card>
  );
};

export default ActionItems;
