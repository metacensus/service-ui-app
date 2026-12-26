import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { AnalysisSession_State, type AnalysisSession } from "@metacensus/library-api";
import { Tooltip } from "@metacensus/library-ui";
import { apiClient } from "@/lib/apiClient";
import { POLL_MS } from "../run/query";
import { PENDING } from "./thread";
import type { ChatThread } from "./thread";

/** What the dot says about the agent. */
export type Presence = "Connected" | "Working" | "Not connected";

/** The presence a session reads as; a session that could not be read, or whose route is not served, is not connected. */
export const presenceOf = (session: AnalysisSession | undefined): Presence =>
  session?.state === AnalysisSession_State.Idle
    ? "Connected"
    : session?.state === AnalysisSession_State.Reading
      ? "Working"
      : "Not connected";

/** The words naming the presence, with since when where the session says. */
export const presenceLabel = (presence: Presence, since: string | undefined) =>
  since ? `${presence} since ${format(new Date(since), "p")}` : presence;

const sessionQuery = (topicId: string, analysisSpecId: string, due: boolean) => ({
  queryKey: ["analysisSession", topicId, analysisSpecId],
  queryFn: () => apiClient.unsigned.getAnalysisSession({ topicId, analysisSpecId }),
  retry: false,
  // A read that failed, or a session that failed, is not read again until the page is.
  refetchInterval: (query: { state: { data: AnalysisSession | undefined; status: string } }) =>
    query.state.status === "error" || query.state.data?.state === AnalysisSession_State.Failed
      ? false
      : due || query.state.data?.state === AnalysisSession_State.Reading
        ? POLL_MS
        : false,
});

/** The 8px dot before the agent's name: filled in the agent's colour while it is
 *  connected, gold while it works, a grey ring when it is not. The session is
 *  read once on open, and again at the chat's pace while a reply is due. */
export function SessionDot({ chat, topicId, analysisSpecId }: { chat: ThreadView; topicId: string; analysisSpecId: string }) {
  const { thread } = useSyncExternalStore(chat.subscribe, chat.getState);
  const last = thread.at(-1);
  const waiting = last?.from === "agent" && last.reply.kind === "text" && last.reply.text === PENDING;
  const { data, isError } = useQuery({ ...sessionQuery(topicId, analysisSpecId, waiting), refetchOnWindowFocus: false });
  const presence = presenceOf(isError ? undefined : data);
  const label = presenceLabel(presence, presence === "Not connected" ? undefined : data?.since);
  const look =
    presence === "Connected"
      ? "bg-(--wb-agent)"
      : presence === "Working"
        ? "bg-(--mc-gold-bold)"
        : "border-2 border-(--mc-grey-mid)";
  return (
    <Tooltip label={label}>
      <span role="img" tabIndex={0} aria-label={label} data-presence={presence} className={`inline-block size-2 shrink-0 rounded-full ${look}`} />
    </Tooltip>
  );
}

type ThreadView = Pick<ChatThread, "subscribe" | "getState">;
