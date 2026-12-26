import AsyncSection from "@/components/shared/AsyncSection";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import { NotAvailable, useProtocol } from "@/features/protocol";
import { isUnserved } from "@/lib/apiClient";
import { useRouterLink } from "@/lib/routerLink";
import { pagesOf } from "../model/pages";

type ProtocolProps = {
  topicId: string;
  protocolQuery: ReturnType<typeof useProtocol>;
  member: boolean;
};

/** The topic's one protocol, its sections listed; everyone opens it on its page, where a member creates and edits it. */
const Protocol = ({ topicId, protocolQuery, member }: ProtocolProps) => {
  const page = useRouterLink()(pagesOf(topicId).protocol);
  const link = { href: page.href, ...page.linkProps };
  return (
    <Card
      title="Protocol"
      level={2}
      action={
        protocolQuery.data && (
          <Button variant="secondary" {...link}>
            Open the protocol
          </Button>
        )
      }
    >
      <AsyncSection
        query={protocolQuery}
        isEmpty={(protocol) => !protocol}
        empty={
          <EmptyState
            action={
              member && (
                <Button variant="secondary" {...link}>
                  Create protocol
                </Button>
              )
            }
            title="This topic has no protocol yet."
          />
        }
        loading={<LoadingState label="Loading the protocol" />}
        error={
          isUnserved(protocolQuery.error) ? (
            <NotAvailable onRetry={() => void protocolQuery.refetch()} />
          ) : (
            <ErrorState onRetry={() => void protocolQuery.refetch()}>Could not load the protocol.</ErrorState>
          )
        }
      >
        {(protocol) => (
          <ul className="text-sm">
            {protocol?.sections.map((section) => (
              <li key={section.sectionId} className="[overflow-wrap:anywhere]">
                {section.title}
                <span className="text-mc-ink-secondary">
                  {" "}
                  · {section.elements.length} {section.elements.length === 1 ? "element" : "elements"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AsyncSection>
    </Card>
  );
};

export default Protocol;
