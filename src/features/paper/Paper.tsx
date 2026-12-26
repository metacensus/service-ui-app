import { ApiError, type Author } from "@metacensus/library-api";
import {
  DescriptionList,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  publicationDateText,
} from "@metacensus/library-ui";
import { isMember, useTopicMembers } from "@/features/members";
import { identifiersLine, Screening, useTopicPapers } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { paperQuery } from "./queries";
import { Versions } from "./Versions";

const authorName = ({ literal, given, family }: Author) =>
  literal || [given, family].filter(Boolean).join(" ");

export default function Paper({ topicId, paperId }: { topicId: string; paperId: string }) {
  const { data, error, isPending, refetch } = useQuery(paperQuery(topicId, paperId));
  const { name } = useTopicPapers(topicId);
  const members = useTopicMembers(topicId);
  const self = useSelf().data?.id;
  // Unknown until both reads answer; a failed member read offers no member controls.
  const member = members.isError ? false : members.data && self ? isMember(members.data, self) : undefined;
  const queue = (useSearch({ strict: false }) as Record<string, unknown>).screen === "queue";
  const top = useRef<HTMLDivElement>(null);
  const loaded = !!data?.publication;
  // A step in the queue opens the next paper at its heading, where keyboard focus follows.
  useEffect(() => {
    if (!queue || !loaded) return;
    const heading = top.current?.querySelector("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
    window.scrollTo(0, 0);
  }, [queue, loaded, paperId]);

  if (isPending) return <LoadingState label="Loading the paper" />;
  const publication = data?.publication;
  if ((error instanceof ApiError && error.status === 404) || (data && !publication))
    return <EmptyState title="Paper not found">This topic has no such paper.</EmptyState>;
  if (!publication)
    return (
      <ErrorState onRetry={() => void refetch()}>The paper could not be loaded.</ErrorState>
    );

  const { title, journal, published, identifiers, abstract, authors } = publication;
  const items = [
    { label: "Authors", value: authors.map(authorName).filter(Boolean).join(", ") },
    { label: "Journal", value: journal },
    { label: "Identifiers", value: identifiersLine(identifiers) },
    { label: "Published", value: publicationDateText(published) },
  ].filter((item) => item.value);

  return (
    <div ref={top} className="my-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)]">
      <div className="grid gap-6 lg:col-start-1">
        <PageHeader title={name(paperId)} description={title} />
        {items.length > 0 && <DescriptionList items={items} />}
        {abstract && <p>{abstract}</p>}
      </div>
      <section aria-labelledby="screening-heading" className="grid content-start gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <h2 id="screening-heading" className="text-2xl font-medium">
          Screening
        </h2>
        {member === undefined ? (
          <LoadingState label="Loading the paper's screening" />
        ) : (
          <Screening
            topicId={topicId}
            paper={{ ...data, publication }}
            member={member}
            queue={queue && member}
          />
        )}
      </section>
      <div className="lg:col-start-1">
        <Versions topicId={topicId} publicationId={publication.id} />
      </div>
    </div>
  );
}
