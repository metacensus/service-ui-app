import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Popover } from "@metacensus/library-ui";

export type LabelledValueProps = {
  /** The wrapper's id, for a control another section points to. */
  id?: string;
  /** The control's name, above its value. */
  label: string;
  value: string;
  /** Set while a proposal changes this control: it shows the proposed `value`, and `was` beneath. */
  proposed?: { was: string };
  /** A proposal that waits to be previewed: an 8px dot marks the control. */
  pending?: boolean;
  /** An Apply just wrote it: it flashes in the member's colour. */
  applied?: boolean;
  /** The popover's content, which edits the value; it may take the function that closes the popover. */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** On the popover, to size it. */
  className?: string;
};

// stand-in: https://github.com/metacensus/library-ui/issues/610
/** A name above its value, with a caret that opens a popover. */
export const LabelledValue = ({ id, label, value, proposed, pending, applied, children, className = "w-72" }: LabelledValueProps) => (
  <div id={id} className="flex min-w-0 flex-col gap-1" data-proposed={proposed ? "" : undefined} data-applied={applied ? "" : undefined}>
    <Popover
      className={className}
      trigger={
        <span
          className={`relative flex min-w-32 max-w-56 flex-col items-start text-left ${
            proposed ? "rounded bg-(--wb-agent) px-2 py-1 text-(--mc-ink-on-agent) ring-2 ring-(--wb-agent) motion-safe:animate-[pulse_1s_ease-out_1]" : ""
          }`}
        >
          <span className="text-xs opacity-80">{label}</span>
          <span className="flex w-full items-center gap-1 text-sm font-medium">
            <span className="truncate">{value}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0" />
          </span>
          {pending && !proposed && (
            <span role="img" aria-label="A proposal is pending" className="absolute -top-1 -right-1 size-2 rounded-full bg-(--wb-agent)" />
          )}
        </span>
      }
    >
      {children}
    </Popover>
    {proposed && <span className="text-xs opacity-70">was {proposed.was}</span>}
  </div>
);
