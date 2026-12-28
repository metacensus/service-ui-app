import { useEffect, useRef, useState, type FocusEvent } from "react";
import type { AnalysisSpec_Change } from "@metacensus/library-api";
import { Button, ChatBlock, Checkbox, Notice, counted } from "@metacensus/library-ui";
import { buttonText, rowsOf, type Line, type Status } from "./model";

export type Applied = {
  used: number;
  of: number;
  /** Where the changes written went, when every one is Your data's: its filters, or its data. */
  into?: "filters" | "data";
  leftOut: readonly string[];
  /** The write also confirmed and ran. */
  andRun: boolean;
};

export type ProposalBlockProps = {
  /** The proposal's effect on the studies that can be pooled and left out, as the agent states it. */
  effect: string;
  /** Its changes from the spec, one line each. */
  lines: readonly Line[];
  status: Status;
  applied?: Applied;
  /** The revision its write made; undefined where it made none. */
  revision?: number;
  /** What its Apply leaves the member to do. */
  note?: string;
  /** A write of this proposal is in flight. */
  busy: boolean;
  /** A write of the spec is in flight, so nothing applies over it. */
  saving: boolean;
  failure?: string;
  /** Puts the ticked changes in view on the canvas, or, with undefined, the spec alone. */
  onPreview: (ticked: readonly AnalysisSpec_Change[] | undefined) => void;
  /** Whether applying these ticked changes also confirms and runs the revision, which names the button **Apply and run**. */
  runs: (ticked: readonly AnalysisSpec_Change[]) => boolean;
  onApply: (ticked: readonly AnalysisSpec_Change[]) => void;
  /** Given while the revision its Apply wrote is still the latest. */
  onUndo?: () => void;
  onDismiss: () => void;
  onRestore: () => void;
};

const titleOf = (lines: readonly Line[]) => `Proposal · ${counted(rowsOf(lines).length, "change", "changes")}`;

/** What a fold says beneath it: the revision written, and the lines left out. */
const detailOf = ({ leftOut }: Applied, revision: number | undefined) =>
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
    {failure && <Notice tone="problem">{failure}</Notice>}
  </ChatBlock>
);

/** One proposal in the chat: live, it offers its changes; otherwise it says
 *  what became of it. */
export function ProposalBlock(props: ProposalBlockProps) {
  const { effect, lines, status, applied, revision, note, busy, saving, failure, onUndo, onRestore } = props;
  if (status === "applied" && applied)
    return (
      <Folded
        text={
          applied.andRun
            ? `Applied ${counted(applied.used, "change", "changes")}`
            : `Used ${applied.used} of ${applied.of}${applied.into ? ` in your ${applied.into}` : ""}`
        }
        detail={applied.andRun ? undefined : detailOf(applied, revision)}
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
 *  canvas; Enter on a change's tick applies it and Escape unpins it. */
function Live({ effect, lines, busy, saving, failure, runs, onPreview, onApply, onDismiss }: ProposalBlockProps) {
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const rows = rowsOf(lines);
  const kept = rows.filter((row) => !unticked.has(row.id));
  const ticked = kept.map((row) => row.line);
  const changes = kept.flatMap((row) => row.changes);
  const showing = !busy && (hovered || focused || pinned);

  const tickedKey = kept.map((row) => row.id).join(" ");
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
  const block = useRef<HTMLDivElement>(null);
  // Escape from anywhere in the block unpins it; Enter on a change's tick applies the ticked ones.
  useEffect(() => {
    const element = block.current;
    if (!element) return;
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinned(false);
        setFocused(false);
      } else if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type === "checkbox") {
        event.preventDefault();
        apply();
      }
    };
    element.addEventListener("keydown", keyDown);
    return () => element.removeEventListener("keydown", keyDown);
  });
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
        ref={block}
        className="flex flex-col gap-2 rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-(--wb-agent)"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={focus}
        onBlur={blur}
      >
        <p className="font-semibold">{title}</p>
        <ul aria-label="Changes" className="flex flex-col gap-1">
          {rows.map(({ id, line }) => (
            <li key={id}>
              <Checkbox
                label={
                  <span className="flex flex-col">
                    <span className="text-(--mc-ink-secondary)">{line.where}</span>
                    <span>{line.what}</span>
                    {line.now && <span className="text-(--mc-ink-secondary)">{line.now}</span>}
                  </span>
                }
                checked={!unticked.has(id)}
                onChange={() =>
                  setUnticked((was) => {
                    const next = new Set(was);
                    if (!next.delete(id)) next.add(id);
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
        {failure && <Notice tone="problem">{failure}</Notice>}
      </div>
    </ChatBlock>
  );
}
