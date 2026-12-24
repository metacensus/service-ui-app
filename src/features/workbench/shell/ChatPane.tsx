// stand-in: https://github.com/metacensus/library-ui/issues/607
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Button, ChevronLeftIcon, ChevronRightIcon, Field, IconButton, Label, Textarea } from "@metacensus/library-ui";
import { cn } from "@/lib/utils";

export type ChatPaneProps = {
  /** The pane's title, the agent's name; it labels the region and the rail. */
  title: string;
  /** What the header holds beside the title. */
  header?: ReactNode;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  /** The thread: `ChatMessage`s and `ChatBlock`s, oldest first. */
  children?: ReactNode;
  /** Shown above the composer; at most three are drawn. */
  suggestions?: readonly string[];
  onSuggestion?: (text: string) => void;
  composer: { label: string; value: string; onChange: (value: string) => void; onSend: () => void };
};

/** A chat on a tinted surface: a header, a scrolling thread, and a composer
 *  pinned to its foot that is never disabled. Folded, it is a 48px rail. */
export function ChatPane({ title, header, folded, onFoldedChange, children, suggestions = [], onSuggestion, composer }: ChatPaneProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const reopen = useRef<HTMLElement>(null);
  const wasFolded = useRef(folded);

  useEffect(() => {
    if (wasFolded.current === folded) return;
    wasFolded.current = folded;
    (folded ? reopen.current?.querySelector("button") : input.current)?.focus();
  }, [folded]);

  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    composer.onSend();
  };

  // Under md the chat stacks under the canvas, the full width, at a height of its own.
  const surface = "order-last flex shrink-0 flex-col border-t border-(--mc-hairline) bg-(--wb-chat-surface) md:order-none md:h-full md:border-t-0 md:border-r";

  if (folded)
    return (
      <aside ref={reopen} aria-label={title} className={cn(surface, "w-full items-center py-3 md:w-12")}>
        <IconButton variant="text" icon={<ChevronRightIcon />} label={`Open ${title}`} onClick={() => onFoldedChange(false)} />
      </aside>
    );

  return (
    <aside aria-label={title} className={cn(surface, "h-[70dvh] w-full md:w-[400px]")}>
      <header className="flex items-center gap-2 border-b border-(--mc-hairline) px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex flex-1 items-center gap-2">{header}</div>
        <IconButton variant="text" icon={<ChevronLeftIcon />} label={`Fold ${title}`} onClick={() => onFoldedChange(true)} />
      </header>
      <ol aria-label="Thread" className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {children}
      </ol>
      <div className="flex flex-col gap-2 px-4 pb-4">
        {suggestions.length > 0 && (
          <ul aria-label="Suggestions" className="flex flex-col items-start gap-2">
            {suggestions.slice(0, 3).map((text) => (
              <li key={text}>
                <Button variant="secondary" size="compact" onClick={() => onSuggestion?.(text)}>
                  {text}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Field>
          <Label className="sr-only">{composer.label}</Label>
          <Textarea
            ref={input}
            rows={3}
            value={composer.value}
            onChange={(event) => composer.onChange(event.target.value)}
            onKeyDown={keyDown}
            className="resize-none"
          />
        </Field>
        <div className="flex justify-end">
          <Button onClick={composer.onSend}>Send</Button>
        </div>
      </div>
    </aside>
  );
}

/** A message: the member's right-aligned on a neutral fill, the agent's as plain text. */
export const ChatMessage = ({ from, children }: { from: "member" | "agent"; children: ReactNode }) => (
  <li
    className={cn(
      "text-sm",
      from === "member" ? "max-w-[85%] self-end rounded-lg bg-(--mc-surface) px-3 py-2" : "self-stretch",
    )}
  >
    {children}
  </li>
);

/** A full-width block, a proposal or a run, with a coloured leading edge. */
export const ChatBlock = ({ edge, label, id, children }: { edge: "agent" | "confirmed"; label: string; id?: string; children: ReactNode }) => (
  <li
    aria-label={label}
    id={id}
    tabIndex={id === undefined ? undefined : -1}
    className={cn(
      "self-stretch rounded-r-md border-l-4 bg-(--mc-card) px-3 py-2 text-sm outline-offset-2 focus:outline-2 focus:outline-(--wb-agent)",
      edge === "agent" ? "border-(--wb-agent)" : "border-(--wb-confirmed)",
    )}
  >
    {children}
  </li>
);
