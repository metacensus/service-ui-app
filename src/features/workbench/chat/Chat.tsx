import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ChatMessage, ChatPane } from "../shell/ChatPane";
import { RunBlock, RunEnded } from "../run/RunBlock";
import { askedOf, pulse } from "./focused";
import "./pulse.css";
import type { AgentReply } from "./seam";
import { SUGGESTIONS, type ChatThread, type Entry } from "./thread";

const AGENT_NAME = "Stats agent";

/** Draws the proposal at `index` of the thread. */
export type ProposalView = (reply: Extract<AgentReply, { kind: "proposal" }>, index: number) => ReactNode;

const EntryView = ({ entry, index, proposal, open }: { entry: Entry; index: number; proposal: ProposalView; open: (analysisId: string) => void }) => {
  if (entry.from === "member") return <ChatMessage from="member">{entry.text}</ChatMessage>;
  if (entry.from !== "agent")
    return entry.from === "run" ? <RunBlock analysis={entry.analysis} onOpen={() => open(entry.analysis.id)} /> : <RunEnded analysis={entry.analysis} />;
  const { reply } = entry;
  switch (reply.kind) {
    case "text":
      return <ChatMessage from="agent">{reply.text}</ChatMessage>;
    case "proposal":
      return proposal(reply, index);
    case "explanation":
      return (
        <ChatMessage from="agent">
          <blockquote className="mb-2 border-l-2 border-(--mc-hairline) pl-2">
            <span className="sr-only">{reply.quote.element}: </span>
            {reply.quote.text}
          </blockquote>
          {reply.text}
        </ChatMessage>
      );
  }
};

/** The chat with the agent, over the seam: the thread starts empty and the
 *  agent answers only what the member sends. `?` on a focused element of the
 *  canvas sends it as an Explain this, opening the chat, and pulses it once. */
export function Chat({
  chat,
  header,
  folded,
  onFoldedChange,
  proposal,
  open,
}: {
  chat: ChatThread;
  header: ReactNode;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  proposal: ProposalView;
  open: (analysisId: string) => void;
}) {
  const { thread, composer } = useSyncExternalStore(chat.subscribe, chat.getState);
  useEffect(() => {
    const ask = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey || !(event.target instanceof Element)) return;
      const asked = askedOf(event.target);
      if (!asked) return;
      event.preventDefault();
      onFoldedChange(false);
      pulse(asked.element);
      void chat.explain(asked.quote);
    };
    document.addEventListener("keydown", ask);
    return () => document.removeEventListener("keydown", ask);
  }, [chat, onFoldedChange]);
  return (
    <ChatPane
      title={AGENT_NAME}
      header={header}
      folded={folded}
      onFoldedChange={onFoldedChange}
      suggestions={thread.length === 0 ? SUGGESTIONS : []}
      onSuggestion={(text) => void chat.send(text)}
      composer={{ label: "Message the agent", value: composer, onChange: chat.fill, onSend: () => void chat.send(composer) }}
    >
      {thread.map((entry, i) => (
        <EntryView key={"analysis" in entry ? entry.from + entry.analysis.id : i} entry={entry} index={i} proposal={proposal} open={open} />
      ))}
    </ChatPane>
  );
}
