import AsyncSection from "@/components/shared/AsyncSection";
import { byPaper, latestScreening, PROPOSAL_LINES, proposalLine, type PaperRow } from "@/features/papers";
import type { PropSigned } from "@metacensus/library-api";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { UseQueryResult } from "@tanstack/react-query";

type PapersProps = {
  papersQuery: UseQueryResult<PaperRow[], Error>;
  screeningQuery: UseQueryResult<PropSigned[], Error>;
  onBulkImport: () => void;
  onSubmit: () => void;
  member: boolean;
};

const countByProposal = (papers: readonly PaperRow[], screening: readonly PropSigned[]) => {
  const screenings = byPaper(screening);
  const lines = papers.map((paper) => proposalLine(latestScreening(screenings.get(paper.id) ?? [])));
  return PROPOSAL_LINES.map((label) => ({ label, value: lines.filter((line) => line === label).length }));
};

/** How many of the topic's papers have each screening proposal as their latest. */
const Papers = ({ papersQuery, screeningQuery, onBulkImport, onSubmit, member }: PapersProps) => {
  const failed = (query: { refetch: () => unknown }) => (
    <ErrorState onRetry={() => void query.refetch()}>Could not load the papers.</ErrorState>
  );
  const loading = <LoadingState label="Loading the papers" />;

  return (
    <Card
      title="Papers"
      level={2}
      actions={
        member && (
          <>
            <Button variant="secondary" onClick={onBulkImport}>
              Import from PubMed
            </Button>
            <Button variant="secondary" onClick={onSubmit}>
              Add paper
            </Button>
          </>
        )
      }
    >
      <AsyncSection
        query={papersQuery}
        isEmpty={(papers) => papers.length === 0}
        empty={
          <EmptyState>
            {member ? "No papers have been submitted to this topic yet." : "The topic's members add its papers."}
          </EmptyState>
        }
        loading={loading}
        error={failed(papersQuery)}
      >
        {(papers) => (
          <AsyncSection query={screeningQuery} isEmpty={() => false} empty={null} loading={loading} error={failed(screeningQuery)}>
            {(screening) => <DescriptionList items={countByProposal(papers, screening)} />}
          </AsyncSection>
        )}
      </AsyncSection>
    </Card>
  );
};

export default Papers;
