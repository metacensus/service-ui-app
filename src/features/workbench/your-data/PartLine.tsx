import { useId, type ReactNode } from "react";

export type PartLineProps = {
  /** The line's id, for a control another section points to. */
  id?: string;
  /** Names the part, and finds its line again. */
  partKey: string;
  label: string;
  /** Every value the part holds, wrapped. */
  value: string;
  /** What the part keeps, for an arm. */
  keeps?: string;
  /** Set while a proposal changes this part: it shows the proposed `value`, and `was` beneath. */
  proposed?: { was: string };
  /** A proposal that waits to be previewed: an 8px dot marks the part. */
  pending?: boolean;
  /** An Apply just wrote it: it flashes in the member's colour. */
  applied?: boolean;
  /** The part's field cannot be read with the question: the line says so beneath its values. */
  caution?: string;
  /** The part's editor is open. */
  chosen: boolean;
  onChoose: () => void;
  /** Fills the trailing slot, which holds its width when empty. */
  mark?: ReactNode;
};

/** One part of the plan on one line: its name, every value it holds, and what it keeps. Choosing it opens its editor. */
export const PartLine = ({ id, partKey, label, value, keeps, proposed, pending, applied, caution, chosen, onChoose, mark }: PartLineProps) => {
  const note = useId();
  return (
    <li id={id} data-proposed={proposed ? "" : undefined} data-applied={applied ? "" : undefined} className="@container relative min-w-0">
      <button
        type="button"
        data-part={partKey}
        aria-pressed={chosen}
        aria-describedby={caution ? `${note}-caution` : undefined}
        onClick={onChoose}
        className={`grid w-full grid-cols-[minmax(4.5rem,6rem)_minmax(0,1fr)_1.5rem] @sm:grid-cols-[minmax(4.5rem,6rem)_minmax(5rem,1fr)_auto_1.5rem] items-start gap-x-3 rounded border-l-[3px] px-2 py-1.5 text-left ${
          chosen ? "border-(--wb-agent) bg-(--wb-code)" : "border-transparent hover:bg-(--wb-code)"
        } ${applied ? "motion-safe:animate-[pulse_1s_ease-out_1]" : ""}`}
      >
        <span className="text-xs font-semibold">
          {label}
        </span>
        <span className={`text-sm break-words ${proposed ? "rounded bg-(--wb-agent) px-1 text-(--mc-ink-on-fill)" : ""}`}>
          {value}
        </span>
        <span data-keeps="" className="col-start-2 row-start-2 text-xs whitespace-nowrap tabular-nums @sm:col-start-3 @sm:row-start-1">
          {keeps}
        </span>
        <span className="col-start-3 row-start-1 flex size-6 items-center justify-center @sm:col-start-4">
          {mark}
        </span>
      </button>
      {pending && !proposed && <span role="img" aria-label="A proposal is pending" className="absolute top-2.5 right-2 size-2 rounded-full bg-(--wb-agent)" />}
      {caution && (
        <span id={`${note}-caution`} className="block pl-[calc(6rem+0.75rem+0.5rem)] text-xs text-(--mc-tone-caution-ink)">
          {caution}
        </span>
      )}
      {proposed && <span className="block pl-[calc(6rem+0.75rem+0.5rem)] text-xs opacity-70">was {proposed.was}</span>}
    </li>
  );
};
