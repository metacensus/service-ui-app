import { useState } from "react";
import { Analysis_Status, type Analysis } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import { ChatBlock } from "../shell/ChatPane";
import { sandboxLabel } from "../entry/model";
import { AFTER_EARLIER_RESULT } from "../result/model";
import { isRunning } from "./query";

/** The run's one line: what ran, and how it ended. */
export const runLine = (analysis: Analysis): string => {
  const what = `rev ${analysis.specRevision} · ${sandboxLabel(analysis.sandbox) ?? "sandbox"}`;
  switch (analysis.status) {
    case Analysis_Status.Complete:
      return `Run complete · ${what}`;
    case Analysis_Status.Failed:
      return `Run failed · ${what}: ${analysis.error}`;
    default:
      return `Running · ${what}`;
  }
};

export type RunBlockViewProps = {
  analysis: Analysis;
  /** Folded to its one line; a running block is never folded. */
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  /** Brings the run's result onto the canvas. */
  onOpen: () => void;
};

const runBlockId = (analysis: Analysis) => `run-${analysis.id}`;

/** A run in the chat: open with its progress while it runs, folded to one line once it ends, and reopened from that line. */
export function RunBlockView({ analysis, folded, onFoldedChange, onOpen }: RunBlockViewProps) {
  const running = isRunning(analysis);
  const open = (
    <Button variant="text" size="compact" onClick={onOpen}>
      Open result
    </Button>
  );
  if (folded && !running)
    return (
      <ChatBlock edge="agent" label="Run" id={runBlockId(analysis)}>
        <p className="flex flex-wrap items-center gap-2">
          <span>{runLine(analysis)}</span>
          <Button variant="text" size="compact" onClick={() => onFoldedChange(false)}>
            Show run
          </Button>
          {open}
        </p>
      </ChatBlock>
    );
  return (
    <ChatBlock edge="agent" label="Run" id={runBlockId(analysis)}>
      <p className="font-semibold">{runLine(analysis)}</p>
      {running ? (
        <>
          <div role="progressbar" aria-label="Run progress" className="mt-2 h-1 overflow-hidden rounded bg-(--mc-hairline)">
            <div className="h-full w-1/3 animate-pulse rounded" style={{ background: "var(--wb-agent)" }} />
          </div>
          {open}
        </>
      ) : (
        <>
          <ul className="mt-1 flex flex-col gap-0.5">
            {analysis.receipt?.fits.map((fit, i) => (
              <li key={i}>
                Fitted revision {fit.specRevision}
                {fit.afterResultSeen && `, ${AFTER_EARLIER_RESULT}`}
              </li>
            ))}
            {analysis.receipt?.library && <li>Library {analysis.receipt.library}</li>}
          </ul>
          <p className="flex flex-wrap items-center gap-2">
            <Button variant="text" size="compact" onClick={() => onFoldedChange(true)}>
              Fold run
            </Button>
            {open}
          </p>
        </>
      )}
    </ChatBlock>
  );
}

/** The chat's block for a run, folded once it ends until the member opens it. */
export function RunBlock({ analysis, onOpen }: { analysis: Analysis; onOpen: () => void }) {
  const [folded, setFolded] = useState(true);
  return <RunBlockView analysis={analysis} folded={folded} onFoldedChange={setFolded} onOpen={onOpen} />;
}

export function RunEnded({ analysis }: { analysis: Analysis }) {
  // Focusing the block scrolls the thread to it.
  const goTo = () => document.getElementById(runBlockId(analysis))?.focus();
  return (
    <li aria-label="Run ended" className="flex flex-wrap items-center gap-2 self-stretch text-sm text-(--mc-ink-secondary)">
      <span>{runLine(analysis)}</span>
      <Button variant="text" size="compact" onClick={goTo}>
        Go to run
      </Button>
    </li>
  );
}
