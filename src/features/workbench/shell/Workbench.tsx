import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AnalysisSandbox_Kind } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { UnlessWithheld } from "@/features/analysis";
import { Chat } from "../chat/Chat";
import { SessionDot } from "../chat/SessionDot";
import { specMessages } from "../chat/seam";
import { ChatThread } from "../chat/thread";
import { specTarget, type Sandbox } from "../entry/model";
import { analysesQuery } from "../entry/useExplorations";
import { useProposals } from "../proposals/useProposals";
import { useShelf } from "../shelf/useShelf";
import { useSpec } from "../spec/useSpec";
import Canvas from "./Canvas";
import { ROLES } from "./roles";
import { kindOf, sandboxInView } from "./sandbox";
import type { SectionChat } from "./section";
import SandboxChip from "./SandboxChip";

type WorkbenchProps = { topicId: string; analysisSpecId: string; sandbox?: Sandbox };

/** The Workbench: the chat with the agent on the left, open until the member
 *  folds it, and the member's canvas on the right. */
const Workbench = (props: WorkbenchProps) => (
  <UnlessWithheld topicId={props.topicId}>
    <WorkbenchSurface {...props} />
  </UnlessWithheld>
);

const WorkbenchSurface = ({ topicId, analysisSpecId: specId, sandbox: address }: WorkbenchProps) => {
  const navigate = useNavigate();
  // The agent's session opens in the spec's sandbox, so a spec naming none takes the one in view before each send.
  const beforeSend = useRef<() => Promise<unknown>>(async () => {});
  const [chat] = useState(() => {
    const messages = specMessages(apiClient.unsigned, topicId, specId);
    return new ChatThread({
      ...messages,
      send: async (message) => {
        await beforeSend.current();
        return messages.send(message);
      },
    });
  });
  useEffect(() => {
    chat.open();
    return chat.close;
  }, [chat]);
  const [folded, setFolded] = useState(false);
  const spec = useSpec({ topicId, analysisSpecId: specId });
  const analyses = useQuery(analysesQuery(topicId));
  const sandbox = sandboxInView(spec.latest?.sandbox, analyses.data ?? [], specId, address);
  // Two results are compared at once, or three while the chat is folded.
  const shelf = useShelf(topicId, spec.latest?.id, folded ? 3 : 2, chat.started);
  const proposals = useProposals(topicId, chat, spec, { sandbox, onStarted: shelf.add });
  // The shelf lists the spec's runs and polls each running one, so the thread holds each as it stands.
  const runs = shelf.analyses.map((a) => `${a.id}:${a.status}`).join(" ");
  useEffect(() => chat.known(shelf.analyses), [chat, runs]);
  // One write at a time, so a choice and a send, or two sends, name it once.
  const naming = useRef<Promise<unknown>>(undefined);
  const writeSandboxIfUnnamed = (chosen: Sandbox | undefined) => {
    if (!chosen || spec.content?.sandbox !== AnalysisSandbox_Kind.Unspecified) return naming.current ?? Promise.resolve();
    naming.current ??= spec.write({ sandbox: kindOf(chosen) }).finally(() => (naming.current = undefined));
    return naming.current;
  };
  // Every render's spec and sandbox, for the send the thread makes later.
  useEffect(() => {
    beforeSend.current = () => writeSandboxIfUnnamed(sandbox);
  });

  const sectionChat: SectionChat = {
    fill: (text) => {
      setFolded(false);
      chat.fill(text);
    },
    explain: (quote) => {
      setFolded(false);
      void chat.explain(quote);
    },
  };

  const choose = (chosen: Sandbox) => {
    // A write that fails here is made again before the first send.
    writeSandboxIfUnnamed(chosen).catch(() => undefined);
    void navigate({
      ...specTarget(topicId, specId, chosen),
      replace: true,
    });
  };

  return (
    <div style={ROLES} className="flex flex-col border-y border-(--mc-hairline) md:h-[calc(100dvh-4rem)] md:min-h-[600px] md:flex-row">
      <Chat
        chat={chat}
        header={
          <>
            {specId !== undefined && <SessionDot chat={chat} topicId={topicId} analysisSpecId={specId} />}
            <SandboxChip sandbox={sandbox} onChoose={choose} />
          </>
        }
        folded={folded}
        onFoldedChange={setFolded}
        proposal={proposals.block}
        open={shelf.select}
      />
      <Canvas topicId={topicId} spec={spec} chat={sectionChat} shelf={shelf} marks={proposals.marks} />
    </div>
  );
};

export default Workbench;
