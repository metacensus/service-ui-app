import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import type { AnalysisSpec_Change } from "@metacensus/library-api";
import { Button, Checkbox, Notice, counted } from "@metacensus/library-ui";
import { ChatBlock } from "../shell/ChatPane";
import { idOf, buttonText, type Line, type Status } from "./model";

/** What a write of a proposal did, for its fold. */
export type Applied = {
  /** The ticked changes written, of `of` in all. */
  used: number;
  of: number;
  /** Every change written is one Your data holds. */
  filters: boolean;
  /** The revision written; undefined where the write made none. */
  revision?: number;
  /** The lines left unticked. */
  leftOut: readonly string[];
  /** The write also confirmed and ran: the held path, which folds as it always has. */
  andRun: boolean;
};

export type ProposalBlockProps = {
  /** The proposal's effect on the studies that can be pooled and left out, as the agent states it. */
  effect: string;
  /** Its changes from the spec, one line each. */
  lines: readonly Line[];
  status: Status;
  /** What its write did. */
  applied?: Applied;
  /** What its write leaves the member to do. */
  note?: string;
  /** A write of this proposal is in flight. */
  busy: boolean;
  /** A write of the spec is in flight, so nothing applies over it. */
  saving: boolean;
  failure?: string;
  /** Puts the ticked changes in view on the canvas, or, with undefined, the spec alone. */
  onPreview: (ticked: readonly AnalysisSpec_Change[] | undefined) => void;
  /** Whether writing these ticked changes also confirms and runs the revision, which names the button **Apply and run**. */
  runs: (ticked: readonly AnalysisSpec_Change[]) => boolean;
  onApply: (ticked: readonly AnalysisSpec_Change[]) => void;
  /** Given while the revision its Apply wrote is still the latest. */
  onUndo?: () => void;
  onDismiss: () => void;
  onRestore: () => void;
};

export const titleOf = (lines: readonly unknown[]) => `Proposal · ${counted(lines.length, "change", "changes")}`;

/** What a fold says beneath it: the revision written, and the lines left out. */
const detailOf = ({ revision, leftOut }: Applied) =>
  [revision !== undefined && `rev ${revision}`, leftOut.length > 0 && `${leftOut.join(", ")} left out`].filter(Boolean).join(" · ") || undefined;

/** A folded block: what became of the proposal, and the way back while there is one. */
const Folded = ({ text, detail, action, onAction, disabled, note, failure }: {
  text: string;
  detail?: string;
  action: string;
  onAction?: () => void;
  disabled: boolean;
  note?: string;
  failure?: string;
}) => (
  <ChatBlock edge="agent" label="Proposal">
    <p className="flex items-center gap-1">
      {text}
      {onAction && (
        <>
          {" ·"}
          <Button variant="text" size="compact" disabled={disabled} onClick={onAction}>
            {action}
          </Button>
        </>
      )}
    </p>
    {detail && <p className="text-(--mc-ink-secondary)">{detail}</p>}
    {note && <p>{note}</p>}
    {failure && <Notice tone="alert">{failure}</Notice>}
  </ChatBlock>
);

/** One proposal in the chat: live, it offers its changes; otherwise it says
 *  what became of it. */
export function ProposalBlock(props: ProposalBlockProps) {
  const { effect, lines, status, applied, note, busy, saving, failure, onUndo, onRestore } = props;
  if (status === "applied" && applied)
    return (
      <Folded
        text={
          applied.andRun
            ? `Applied ${counted(applied.used, "change", "changes")}`
            : `Used ${applied.used} of ${applied.of}${applied.filters ? " in your filters" : ""}`
        }
        detail={applied.andRun ? undefined : detailOf(applied)}
        action="Undo"
        onAction={onUndo}
        disabled={busy || saving}
        note={note}
        failure={failure}
      />
    );
  if (status === "dismissed") return <Folded text="Proposal dismissed" action="Restore" onAction={onRestore} disabled={busy} />;
  if (status === "superseded")
    return (
      <ChatBlock edge="agent" label="Proposal">
        <p className="font-semibold">{titleOf(lines)}</p>
        <p>{effect}</p>
        <p className="text-(--mc-ink-secondary)">Superseded by a newer proposal.</p>
      </ChatBlock>
    );
  return <Live {...props} />;
}

/** The live proposal: its changes, each ticked to apply, and its effect.
 *  Hovering it, focusing it or pressing Preview puts it in view on the
 *  canvas; Enter on the block applies it and Escape unpins it. */
function Live({ effect, lines, busy, saving, failure, runs, onPreview, onApply, onDismiss }: ProposalBlockProps) {
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ticked = lines.filter((line) => !unticked.has(idOf(line.change)));
  const changes = ticked.map((line) => line.change);
  const showing = !busy && (hovered || focused || pinned);

  const tickedKey = changes.map(idOf).join(" ");
  const shown = useRef(false);
  useEffect(() => {
    if (!showing && !shown.current) return;
    shown.current = showing;
    onPreview(showing ? changes : undefined);
  }, [showing, tickedKey]);
  useEffect(() => () => void (shown.current && onPreview(undefined)), []);

  const title = titleOf(lines);
  const blocked = busy || saving || ticked.length === 0;
  const apply = () => !blocked && onApply(changes);
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setPinned(false);
      setFocused(false);
    } else if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      apply();
    }
  };
  const blur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  };
  const focus = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(true);
  };

  return (
    <ChatBlock edge="agent" label="Proposal">
      <div
        role="group"
        aria-label={title}
        tabIndex={0}
        className="flex flex-col gap-2 rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-(--wb-agent)"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={focus}
        onBlur={blur}
        onKeyDown={keyDown}
      >
        <p className="font-semibold">{title}</p>
        <ul aria-label="Changes" className="flex flex-col gap-1">
          {lines.map((line) => (
            <li key={idOf(line.change)}>
              <Checkbox
                label={
                  <span className="flex flex-col">
                    <span className="text-(--mc-ink-secondary)">{line.where}</span>
                    <span>{line.what}</span>
                    {line.now && <span className="text-(--mc-ink-secondary)">{line.now}</span>}
                  </span>
                }
                checked={!unticked.has(idOf(line.change))}
                onChange={() =>
                  setUnticked((was) => {
                    const next = new Set(was);
                    if (!next.delete(idOf(line.change))) next.add(idOf(line.change));
                    return next;
                  })
                }
              />
            </li>
          ))}
        </ul>
        <p>{effect}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="compact" disabled={blocked} onClick={apply}>
            {buttonText(ticked, runs(changes))}
          </Button>
          <Button size="compact" variant="secondary" aria-pressed={pinned} onClick={() => setPinned(!pinned)}>
            Preview
          </Button>
          <Button size="compact" variant="text" disabled={busy} onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
        {failure && <Notice tone="alert">{failure}</Notice>}
      </div>
    </ChatBlock>
  );
}
