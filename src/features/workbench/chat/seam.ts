import {
  AnalysisChatMessage_Role,
  type AnalysisChatMessage,
  type AnalysisChatMessage_About,
  type AnalysisChatMessage_Proposal_Reason,
  type UnsignedClient,
} from "@metacensus/library-api";
import { whole } from "../proposals/model";
import type { SpecPatch } from "../spec/model";

/** What the member sends; an Explain this carries the element it asks about. */
export type MemberMessage = { text: string; quote?: Quote };

/** The element of the canvas an explanation answers, as the canvas names it and as it reads there. */
export type Quote = { element: string; text: string; names?: Names };

/** What names the element in the analysis: the analysis, step and receipt ref of a value, or a run's cell. An element nothing names has none. */
export type Names = Partial<Omit<AnalysisChatMessage_About, "quote">>;

/** One thing the agent sends back. */
export type AgentReply =
  | { kind: "text"; text: string }
  /** A change to the spec, and the effect the agent states it has. The member applies it or not. `seq` is the message's, which a
   *  revision that applies it records as `fromProposal`; `baseRevision` is the revision it was proposed over; `reasons` say why the agent set each part and step parameter. */
  | { kind: "proposal"; patch: SpecPatch; effect: string; seq: number; baseRevision: number; reasons: readonly AnalysisChatMessage_Proposal_Reason[] }
  | { kind: "explanation"; quote: Quote; text: string }
  /** A line the page says in the agent's place, why a message did not go or the thread could not be read: plain text, never from the API. */
  | { kind: "status"; text: string };

/** The one seam between the chat and the agent: a spec's conversation, in
 *  which the agent answers a member's message later and never speaks first. */
export type Messages = {
  list(after: number): Promise<readonly AnalysisChatMessage[]>;
  send(message: MemberMessage): Promise<AnalysisChatMessage>;
};

export const NOT_CONNECTED = "The agent is not connected yet, so it can't answer here. Your plan and data stay yours to edit on the canvas.";

export const isAgent = (message: AnalysisChatMessage) => message.role === AnalysisChatMessage_Role.Agent;

/** A `Quote` travels as its display text under the names of its element; an element nothing names sends the text alone. */
const aboutOf = ({ text, names }: Quote): AnalysisChatMessage_About => ({ analysisId: "", step: "", ref: "", ...names, quote: text });

/** The element an agent's `about` names; "Canvas" as `askedOf` names one outside a section. */
const elementOf = ({ cell, ref, step }: AnalysisChatMessage_About) => (cell ? `${cell.field} of row ${cell.rowId}` : ref || step || "Canvas");

/** An agent's message as the chat draws it. A proposal is the whole spec
 *  update, so its patch names every part; its text is the effect it states. */
export const replyOf = ({ text, about, proposal, seq }: AnalysisChatMessage): AgentReply => {
  if (proposal) return { kind: "proposal", patch: whole(proposal), effect: text, seq, baseRevision: proposal.baseRevision, reasons: proposal.reasons };
  if (about) return { kind: "explanation", quote: { element: elementOf(about), text: about.quote }, text };
  return { kind: "text", text };
};

/** One saved spec's conversation, through the API's analysis message routes. */
export const specMessages = (
  api: Pick<UnsignedClient, "listAnalysisChatMessages" | "sendAnalysisChatMessage">,
  topicId: string,
  analysisSpecId: string,
): Messages => ({
  list: (after) => api.listAnalysisChatMessages({ topicId, analysisSpecId, after }),
  send: ({ text, quote }) => api.sendAnalysisChatMessage({ topicId, analysisSpecId, text, about: quote && aboutOf(quote) }),
});
