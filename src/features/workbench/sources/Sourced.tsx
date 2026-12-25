import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Popover } from "@metacensus/library-ui";
import { pulse } from "../chat/focused";
import type { SectionChat, SourceSlot } from "../shell/section";
import { useSourceData, type SourceData } from "./data";
import { FocusMode } from "./FocusMode";
import { quoteOf, soughtOf, sourceOf, type Printed, type Source, type SourceReads } from "./model";
import { SourceCard } from "./SourceCard";
import "./sources.css";

// stand-in: https://github.com/metacensus/library-ui/issues/613. SourceRef, which the Design names, previews a
// value's places on hover and hands a click to `onOpen`, but no Popover opens
// from there: library-ui's Popover opens only from its own trigger, so the
// trigger is the Popover's, styled as SourceRef in sources.css.
type SourcedProps = {
  source: Source | undefined;
  data: SourceData;
  chat: SectionChat;
  /** Called as the member reaches the value, by pointer or focus, so its source is read before it opens. */
  onReach: () => void;
  children: ReactNode;
};

/** A sourced value: a trigger, the value as its section draws it, that opens
 *  its source anchored to it, and its passage in focus mode, which sits in
 *  the body since a section may draw the value inside a paragraph. Until the
 *  source is read, the trigger names no quote and the popover says it is reading. */
function Sourced({ source, data, chat, onReach, children }: SourcedProps) {
  const element = useRef<HTMLSpanElement>(null);
  const [passage, setPassage] = useState<Printed>();
  const [open, setOpen] = useState(false);
  const quote = source && quoteOf(source, data.name);
  return (
    <span
      ref={element}
      data-wb-source=""
      data-wb-element={quote?.element}
      data-wb-text={quote?.text}
      data-wb-about={quote?.names && JSON.stringify(quote.names)}
      onPointerEnter={onReach}
      onFocus={onReach}
    >
      <Popover trigger={children} variant="text" className="max-w-[min(26rem,100vw-2rem)]">
        {(close) =>
          !source || !quote ? (
            <p className="p-3 text-sm">Reading where this value comes from.</p>
          ) : (
            <SourceCard
              source={source}
              name={data.name}
              onOpenPassage={(printed) => {
                close();
                setPassage(printed);
                setOpen(true);
              }}
              onExplain={() => {
                close();
                if (element.current) pulse(element.current);
                chat.explain(quote);
              }}
            />
          )
        }
      </Popover>
      {passage &&
        source &&
        createPortal(
          <FocusMode
            open={open}
            onClose={() => setOpen(false)}
            printed={passage}
            study={data.name(passage.paperId)}
            file={data.fileOf(passage.paperId)}
            sought={soughtOf(source, passage)}
          />,
          document.body,
        )}
    </span>
  );
}

/** A section's source slot: each value it draws through the slot opens its
 *  source. What sources resolve against is read once the member first
 *  reaches one, so a section never opened to its sources reads nothing more;
 *  once the reads settle, a value whose source is still unknown is drawn plain. */
export function useSources(reads: SourceReads, chat: SectionChat): SourceSlot {
  const [wanted, setWanted] = useState(false);
  const data = useSourceData(reads, wanted);
  return ({ reference, children }) => {
    const source = sourceOf(reference, data);
    return !source && data.settled ? (
      children
    ) : (
      <Sourced source={source} data={data} chat={chat} onReach={() => setWanted(true)}>
        {children}
      </Sourced>
    );
  };
}
