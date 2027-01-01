import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, type Analysis, type AnalysisSpec } from "@metacensus/library-api";
import type { AnalysisSpecChange } from "@metacensus/library-ui";
import type { AgentReply } from "../chat/seam";
import type { ChatThread } from "../chat/thread";
import type { Sandbox } from "../entry/model";
import { heldOf } from "../run/model";
import { runFailure, startRun } from "../run/RunButton";
import { useAuthorship } from "../spec/useAuthorship";
import { applyPatch, type SpecContent, type SpecPatch } from "../spec/model";
import { type SpecHandle } from "../spec/useSpec";
import { CONFIRM_STALE_NOTICE, confirmRevision } from "../studies/confirm";
import { apiClient } from "@/lib/apiClient";
import { runsQuery } from "@/features/extraction";
import { changesModel, idOf, intoOf, leftOutText, lineOf, linesOf, picked, rowsOf, runsOnApply, statusOf, undoable, whole, type Line, type Marks, type Row } from "./model";
import { ProposalBlock, type Applied } from "./ProposalBlock";
import { useTopicPapers } from "@/features/papers";
import { useRunData } from "../your-data/useRunData";
import { specQuery } from "../spec/queries";

/** What an applied change to the model leaves the member to do. */
export const CONFIRM_THEN_RUN = "The model changed, so this revision is not confirmed yet. Confirm the studies below, then run it.";

/** What an Apply and run did beyond the write. */
const CONFIRMED = "Confirmed the studies in your name.";
export const CONFIRMED_AND_RUNNING = `${CONFIRMED} Started the run.`;

type Proposal = Extract<AgentReply, { kind: "proposal" }>;

type Acted =
  /** `revision` is the one the Apply wrote; its Undo stands only while that revision is the latest. */
  | { status: "applied"; applied: Applied; previous: SpecContent; revision: number | undefined; note?: string }
  | { status: "dismissed" };

export type ProposalRun = { sandbox: Sandbox | undefined; onStarted: (analysis: Analysis) => void };

const writeFailure = (error: unknown) =>
  `The change was not saved: ${error instanceof ApiError ? (error.failure?.error ?? error.message) : "the write failed"}.`;

/** The chat's proposals: which one is live, what each became, and what the
 *  canvas marks for them. Each previews, applies and undoes through the spec
 *  hook; one that only changes steps over a confirmed revision applies, then
 *  confirms and runs, in one click. */
export function useProposals(topicId: string, chat: ChatThread, spec: SpecHandle, run: ProposalRun): {
  /** Draws the proposal at `index` of the thread. */
  block: (reply: Proposal, index: number) => ReactNode;
  marks: Marks;
} {
  const queryClient = useQueryClient();
  const { thread } = useSyncExternalStore(chat.subscribe, chat.getState);
  const newest = thread.reduce((last, entry, i) => (entry.from === "agent" && entry.reply.kind === "proposal" ? i : last), -1);
  const [acted, setActed] = useState<ReadonlyMap<number, Acted>>(new Map());
  const [busy, setBusy] = useState<number>();
  const [failure, setFailure] = useState<{ index: number; text: string }>();
  const base = spec.content;
  const { sandbox } = run;
  const { data } = useRunData(topicId, base?.selection);
  const { name: paper } = useTopicPapers(topicId);
  const { data: runs } = useQuery(runsQuery(topicId));
  const dataSetName = (runId: string) => runs?.find((r) => r.id === runId)?.name ?? runId;

  const act = (index: number, next: Acted | undefined) =>
    setActed((was) => {
      const map = new Map(was);
      if (next) map.set(index, next);
      else map.delete(index);
      return map;
    });

  /** Confirms the revision an Apply wrote, through the studies' confirmation,
   *  and runs it in `sandbox`. */
  const confirmAndRun = async (written: AnalysisSpec, sandbox: Sandbox): Promise<{ note: string; failure?: string }> => {
    const key = specQuery(written.topicId, written.id).queryKey;
    let confirmation;
    try {
      const outcome = await confirmRevision(apiClient.unsigned, written);
      if (outcome.kind === "stale") {
        queryClient.setQueryData(key, outcome.latest);
        return { note: CONFIRM_THEN_RUN, failure: CONFIRM_STALE_NOTICE };
      }
      confirmation = outcome.confirmation;
    } catch {
      return { note: CONFIRM_THEN_RUN, failure: "The studies could not be confirmed. Confirm them below, then run it." };
    }
    queryClient.setQueryData(key, { ...written, confirmation });
    try {
      run.onStarted(await startRun(confirmation, sandbox));
      return { note: CONFIRMED_AND_RUNNING };
    } catch (error) {
      return { note: CONFIRMED, failure: runFailure(error) };
    }
  };

  /** Writes a patch over the spec and marks the block with what `next` makes
   *  of the revision written, unless a newer revision was met first, which the
   *  spec hook says. With `andRun`, a saved revision is then confirmed and run.
   *  `fromProposal` is the `seq` of the proposal the patch applies, which the
   *  revision records; an Undo applies none. */
  const write = async (
    index: number,
    patch: SpecPatch,
    next: (previous: SpecContent, revision: number | undefined, note?: string) => Acted | undefined,
    andRun = false,
    fromProposal?: number,
  ) => {
    if (!base) return;
    setBusy(index);
    setFailure(undefined);
    spec.preview(undefined);
    try {
      const outcome = await spec.write(patch, fromProposal);
      if (outcome.kind === "stale") return;
      const ran = andRun && sandbox ? await confirmAndRun(outcome.spec, sandbox) : undefined;
      if (ran?.failure) setFailure({ index, text: ran.failure });
      act(index, next(base, outcome.spec.revision, ran?.note));
    } catch (error) {
      setFailure({ index, text: writeFailure(error) });
    } finally {
      setBusy(undefined);
    }
  };

  const block = (reply: Proposal, index: number) => {
    const heldAfter = (ticked: readonly AnalysisSpecChange[]) => (base ? heldOf(applyPatch(base, picked(base, reply.patch, ticked))) : []);
    const runs = (ticked: readonly AnalysisSpecChange[]) => runsOnApply(ticked, Boolean(spec.latest?.confirmation), sandbox !== undefined, heldAfter(ticked));
    const after = base && applyPatch(base, reply.patch);
    const lines: Line[] = base && after ? linesOf(base, reply.patch).map((change) => ({ change, ...lineOf(change, base, after, { data, paper, run: dataSetName }) })) : [];
    const rows = rowsOf(lines);
    const split = (ticked: readonly AnalysisSpecChange[]) => {
      const ids = new Set(ticked.map(idOf));
      const isTaken = (row: Row) => row.changes.some((change) => ids.has(idOf(change)));
      return { taken: rows.filter(isTaken).map((row) => row.line), left: rows.filter((row) => !isTaken(row)).map((row) => row.line) };
    };
    const done = acted.get(index);
    const canUndo = done?.status === "applied" && undoable(done.revision, spec.latest?.revision);
    return (
      <ProposalBlock
        effect={reply.effect}
        lines={lines}
        status={statusOf(index, newest, done?.status)}
        applied={done?.status === "applied" ? done.applied : undefined}
        revision={done?.status === "applied" ? done.revision : undefined}
        note={done?.status === "applied" ? done.note : undefined}
        busy={busy === index}
        saving={spec.saving}
        failure={failure?.index === index ? failure.text : undefined}
        runs={runs}
        onPreview={(ticked) => spec.preview(ticked && base ? picked(base, reply.patch, ticked) : undefined)}
        onApply={(ticked) => {
          if (!base) return;
          const { taken, left } = split(ticked);
          void write(
            index,
            picked(base, reply.patch, ticked),
            (previous, revision, note) => ({
              status: "applied",
              applied: { used: taken.length, of: rows.length, into: intoOf(taken), leftOut: left.map(leftOutText), andRun: runs(ticked) },
              previous,
              revision,
              note: note ?? (changesModel(ticked) && heldAfter(ticked).length === 0 ? CONFIRM_THEN_RUN : undefined),
            }),
            runs(ticked),
            reply.seq,
          );
        }}
        onUndo={canUndo ? () => void write(index, whole(done.previous), () => undefined) : undefined}
        onDismiss={() => act(index, { status: "dismissed" })}
        onRestore={() => act(index, undefined)}
      />
    );
  };

  // A proposal posted over revision b is applied over b or a later revision, so every revision that records one lies above the lowest b.
  const since = thread.reduce<number | undefined>(
    (lowest, entry) => (entry.from === "agent" && entry.reply.kind === "proposal" ? Math.min(lowest ?? Infinity, entry.reply.baseRevision) : lowest),
    undefined,
  );
  const messages = thread.flatMap((entry) => (entry.from === "agent" && entry.reply.kind === "proposal" ? [{ seq: entry.reply.seq, proposal: { reasons: entry.reply.reasons } }] : []));
  const authorship = useAuthorship(topicId, spec.latest, since, messages);
  const live = newest >= 0 && !acted.has(newest) ? thread[newest] : undefined;
  const patch = live?.from === "agent" && live.reply.kind === "proposal" ? live.reply.patch : undefined;
  return {
    block,
    marks: {
      pending: patch && base && !spec.view?.proposed ? linesOf(base, patch) : undefined,
      set: authorship?.set,
      removed: authorship?.removed,
    },
  };
}
