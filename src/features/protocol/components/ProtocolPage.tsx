import { Button, EmptyState, ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { useId, useState } from "react";

import { isMember, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { isUnserved } from "@/lib/failure";
import { useProtocol } from "../data/queries";
import type { Protocol } from "../model/protocol";
import { sameSections } from "../model/registration";
import { NotAvailable } from "./NotAvailable";
import { ProtocolCreate } from "./ProtocolCreate";
import { ProtocolDraft } from "./ProtocolDraft";
import { ProtocolSections } from "./ProtocolSections";
import { RegisterPanel } from "./RegisterPanel";

/** A topic with no protocol yet; a member creates it here. */
function NoProtocol({ topicId, member }: { topicId: string; member: boolean }) {
  const [creating, setCreating] = useState(false);
  if (creating) return <ProtocolCreate topicId={topicId} onDone={() => setCreating(false)} />;
  return (
    <EmptyState
      title="No protocol yet"
      action={
        member ? (
          <Button variant="secondary" onClick={() => setCreating(true)}>
            Create protocol
          </Button>
        ) : undefined
      }
    >
      This topic has no protocol. It says what is extracted from each paper.
    </EmptyState>
  );
}

/**
 * A topic's protocol, edited in place by its members and registered by any of them; a non-member reads it.
 * The page holds the draft's edits, so the registration knows whether the draft shown is the one saved.
 */
export function ProtocolPage({ topicId }: { topicId: string }) {
  const draftHeading = useId();
  const registrationHeading = useId();
  const protocol = useProtocol(topicId);
  const self = useSelf();
  const members = useTopicMembers(topicId);
  const [edits, setEdits] = useState<Protocol | null>(null);

  const pending = protocol.isPending || (!protocol.isError && (members.isPending || self.isPending));
  const view = () => {
    if (isUnserved(protocol.error)) return <NotAvailable onRetry={() => void protocol.refetch()} />;
    if (protocol.isError)
      return <ErrorState onRetry={() => void protocol.refetch()}>The protocol could not be loaded.</ErrorState>;

    // A membership that could not be read shows the protocol read-only; the server holds every write to members either way.
    const member = !!self.data && isMember(members.data ?? [], self.data.id);
    const saved = protocol.data;
    // Only a pending read has no data, and `pending` has held that back; this narrows the type.
    if (saved === undefined) return null;
    if (saved === null) return <NoProtocol topicId={topicId} member={member} />;

    const draft = edits ?? saved;
    const dirty = edits !== null && !sameSections(edits, saved);

    return (
      <div className="flex flex-col gap-6">
        {(members.isError || self.isError) && (
          <Notice tone="info" title="Your membership could not be read">
            <p>So the protocol is shown read-only.</p>
            <Button
              className="mt-2"
              variant="secondary"
              onClick={() => void Promise.all([members.refetch(), self.refetch()])}
            >
              Retry
            </Button>
          </Notice>
        )}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <aside aria-labelledby={registrationHeading} className="order-first flex flex-col gap-4 lg:order-last">
            <h2 id={registrationHeading} className="text-xl font-semibold">
              Registration
            </h2>
            <RegisterPanel topicId={topicId} protocol={saved} member={member} dirty={dirty} />
          </aside>
          <section aria-labelledby={draftHeading} className="flex min-w-0 flex-col gap-4">
            <h2 id={draftHeading} className="text-xl font-semibold">
              Draft
            </h2>
            {member ? (
              <ProtocolDraft
                topicId={topicId}
                draft={draft}
                dirty={dirty}
                onChange={setEdits}
                onSaved={() => setEdits(null)}
                onDiscard={() => setEdits(null)}
              />
            ) : (
              <ProtocolSections protocol={saved} />
            )}
          </section>
        </div>
      </div>
    );
  };
  return (
    <LoadingState label="Loading the protocol" loading={pending || protocol.isFetching || members.isFetching || self.isFetching}>
      {!pending && view()}
    </LoadingState>
  );
}
