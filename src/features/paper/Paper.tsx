import { ApiError, type Author } from "@metacensus/library-api";
import {
  DescriptionList,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  publicationDateText,
} from "@metacensus/library-ui";
import { identifiersLine, useTopicPapers } from "@/features/papers";
import { useQuery } from "@tanstack/react-query";
import { paperQuery } from "./queries";
import { Versions } from "./Versions";

const authorName = ({ literal, given, family }: Author) =>
  literal || [given, family].filter(Boolean).join(" ");

export default function Paper({ topicId, paperId }: { topicId: string; paperId: string }) {
  const { data, error, isPending, refetch } = useQuery(paperQuery(topicId, paperId));
  const { name } = useTopicPapers(topicId);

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
    <div className="my-6 flex flex-col gap-6">
      <PageHeader
        title={name(paperId)}
        description={title}
      />
      {items.length > 0 && <DescriptionList items={items} />}
      {abstract && <p>{abstract}</p>}
      <Versions topicId={topicId} publicationId={publication.id} />
    </div>
  );
}
