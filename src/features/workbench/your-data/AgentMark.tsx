import { useRef } from "react";
import { Button, Popover } from "@metacensus/library-ui";

/** What a chip says of the agent's hand in it: the revision that set it, who used the proposal, what the chip was, and what Ask why sends. */
export type AgentMarkProps = {
  revision: number;
  by: string;
  /** What the chip was; a mark on a whole part says none. */
  was?: string;
  /** What hover and focus read, where the mark is not on a chip. */
  label?: string;
  onAsk: (line: Element) => void;
};

/** The mark on a chip the agent set: an "agent" pill that says on hover and focus the revision that set the chip and what it was (no part of the data part holds a reason, so none is shown), and, pressed, says who used the proposal and what the chip was, with Ask why. */
export const AgentMark = ({ revision, by, was, label, onAsk }: AgentMarkProps) => {
  const root = useRef<HTMLSpanElement>(null);
  return (
    <span ref={root}>
      <Popover
        trigger={
          <span className="inline-flex min-h-6 items-center rounded bg-(--wb-agent) px-2 text-xs text-(--mc-ink-on-agent)">
            agent
          </span>
        }
        label={label ?? `agent, set in rev ${revision}${was === undefined ? "" : `, was ${was}`}`}
        variant="text"
        className="max-w-[min(22rem,100vw-2rem)]"
      >
        {(close) => (
          <div className="flex flex-col gap-2 p-3 text-sm">
            <p>
              Set by the agent&apos;s proposal in rev {revision}, used by {by}.
              {was !== undefined && ` Was ${was}.`}
            </p>
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => {
                close();
                if (root.current)
                  onAsk(root.current.closest("li") ?? root.current);
              }}
            >
              Ask why
            </Button>
          </div>
        )}
      </Popover>
    </span>
  );
};
