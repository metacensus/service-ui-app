import { useRouterLink } from "@/lib/routerLink";
import type { Progress } from "../model";
import { Button, Card, EmptyState, Notice } from "@metacensus/library-ui";

type AnalysisReadinessProps = {
  topicId: string;
  /** Whether the topic has an extraction run. */
  hasRun: boolean;
  /** Mandatory review items judged of all of them; null while unknown. */
  mandatory: Progress | null;
};

const Readiness = ({ mandatory }: { mandatory: Progress | null }) => {
  if (mandatory === null) {
    return (
      <Notice tone="info" title="Further adjudication needed before analysis">
        Not enough of the extracted data has been adjudicated yet. Adjudicate more of it, then return here to run analyses.
      </Notice>
    );
  }
  const { judged, total } = mandatory;
  const of = `${judged.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} mandatory ${total === 1 ? "item" : "items"} judged.`;
  if (total === 0) {
    return (
      <Notice tone="info" title="No mandatory items">
        Nothing needs a judgment before analysis.
      </Notice>
    );
  }
  if (judged === total) {
    return (
      <Notice tone="success" title="Every mandatory item is judged">
        {of}
      </Notice>
    );
  }
  return (
    <Notice tone="info" title="Further adjudication needed before analysis">
      {of} Adjudicate the rest, then return here to run analyses.
    </Notice>
  );
};

/** Shows no analysis: it sends the user to adjudicate the data first. */
const AnalysisReadiness = ({ topicId, hasRun, mandatory }: AnalysisReadinessProps) => {
  const adjudicate = useRouterLink()(`/topics/${topicId}/topic-review`);
  if (!hasRun) {
    return (
      <Card title="Analysis and results" level={2}>
        <EmptyState>Analysis opens once the papers are extracted and reviewed.</EmptyState>
      </Card>
    );
  }
  return (
    <Card
      title="Analysis and results"
      level={2}
      actions={
        <Button variant="secondary" href={adjudicate.href} {...adjudicate.linkProps}>
          Adjudicate now
        </Button>
      }
    >
      <Readiness mandatory={mandatory} />
    </Card>
  );
};

export default AnalysisReadiness;
