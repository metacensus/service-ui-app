"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChatMessage, ChatPane, Notice } from "@metacensus/library-ui";
import type { AnalysisCell } from "@metacensus/library-api";
import { useGetUserId } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import UnlessWithheld from "@/features/analysis/components/UnlessWithheld";
import { saveFailedMessage } from "@/features/extraction";
import { useTopicPapers } from "@/features/papers";
import { runMessages } from "../../data/runChat";
import { useApprovedRun } from "../../hooks/useApprovedRun";
import { useCiteLabels } from "../../hooks/useCiteLabels";
import { useMemberName } from "../../hooks/useMemberName";
import { useRunSnapshot } from "../../hooks/useRunSnapshot";
import { appliedList } from "../../model/runChat";
import { RunChatThread } from "../../model/runChatThread";
import { Of } from "../Of";
import { CiteLens } from "./CiteLens";
import { ProposalBlock } from "./ProposalBlock";

const SUGGESTIONS = ["Which papers report the primary outcome?", "Which papers should leave the approved version?"];

/** Data's chat: the member's own conversation about the run, over the run message routes. */
export default function DataChat(props: DataChatProps) {
  return (
    <UnlessWithheld topicId={props.topicId}>
      <DataChatThread {...props} />
    </UnlessWithheld>
  );
}

type DataChatProps = { topicId: string; runId: string; /** Whether the chat is on screen: a hidden chat is not read. */ active?: boolean };

function DataChatThread({ topicId, runId, active = true }: DataChatProps) {
  const chat = useMemo(() => new RunChatThread(runMessages(apiClient.unsigned, topicId, runId)), [topicId, runId]);
  useEffect(() => {
    if (!active) return;
    chat.open();
    return chat.close;
  }, [chat, active]);
  const { entries, composer, note } = useSyncExternalStore(chat.subscribe, chat.getState);

  const approved = useApprovedRun(topicId, runId);
  const { userId } = useGetUserId();
  const nameOf = useMemberName(topicId);
  const manifest = useRunSnapshot(topicId).manifestQuery.data;
  const { name } = useTopicPapers(topicId);
  const hasCites = entries.some((entry) => entry.from === "agent" && entry.message.cites.length > 0);
  const citeLabel = useCiteLabels(topicId, runId, hasCites);
  const [cited, setCited] = useState<AnalysisCell | null>(null);
  const papers = manifest?.papers.length ?? 0;
  const inCount = papers - (manifest?.papers.filter((p) => approved.removed.has(p.paper_id)).length ?? 0);

  return (
    <div className="mt-4 flex flex-col gap-2">
      {approved.hasVersion && papers > 0 && (
        <p className="text-sm text-foreground" data-testid="chat-summary">
          <strong><Of count={inCount} total={papers} /> papers</strong> are in the approved version.
        </p>
      )}
      <ChatPane
        title="Ask about this run"
        className="min-h-[28rem] w-full max-w-none rounded-lg border"
        suggestions={entries.length === 0 ? SUGGESTIONS : []}
        onSuggest={(text) => chat.fill(text)}
        draft={composer}
        onDraftChange={chat.fill}
        onSend={() => void chat.send()}
        composerLabel="Message the agent"
      >
        {entries.map((entry, i) =>
          entry.from === "member" ? (
            <ChatMessage key={i} from="member">
              {entry.text}
            </ChatMessage>
          ) : (
            <ChatMessage key={entry.message.seq} from="agent">
              <p className="whitespace-pre-wrap">{entry.message.text}</p>
              {entry.message.cites.length > 0 && (
                <ul aria-label="Cited values" className="mt-2 flex flex-wrap gap-2">
                  {entry.message.cites.map((cite) => (
                    <li key={`${cite.rowId}/${cite.field}`}>
                      <button
                        type="button"
                        onClick={() => setCited(cite)}
                        className="text-xs font-bold text-mc-ink-accent underline decoration-mc-line-accent underline-offset-2 hover:decoration-mc-ink-accent focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {citeLabel(cite)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {entry.message.proposal && (
                <div className="mt-3">
                  <ProposalBlock
                    proposal={entry.message.proposal}
                    approved={approved}
                    titleFor={name}
                    nameOf={nameOf}
                    canApply={Boolean(userId)}
                    onApply={async () => {
                      const run = approved.version;
                      if (!userId || !run || !entry.message.proposal) return null;
                      const outcome = await approved.save(
                        appliedList(entry.message.proposal, run.removed, userId, new Date()),
                        run.revision
                      );
                      return outcome.ok ? null : saveFailedMessage(outcome, nameOf, "apply");
                    }}
                  />
                </div>
              )}
            </ChatMessage>
          )
        )}
      </ChatPane>
      <div role="status" aria-live="polite">
        {note && <Notice tone={note.tone === "alert" ? "alert" : "info"}>{note.text}</Notice>}
      </div>
      <CiteLens topicId={topicId} cell={cited} onClose={() => setCited(null)} />
    </div>
  );
}
