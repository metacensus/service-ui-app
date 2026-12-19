import { Button, Excerpt } from "@metacensus/library-ui";
import { whereOf, type Printed, type Source } from "./model";

export type SourceCardProps = {
  source: Source;
  name: (paperId: string) => string;
  /** Opens the first place in focus mode; unset where no paper prints the value. */
  onOpenPassage?: (printed: Printed) => void;
  onExplain: () => void;
};

/** A place as Excerpt draws it: the engine's words, found in the PDF only by
 *  searching it, so it lands as approximate, captioned by where the paper puts it. */
const PrintedAt = ({ printed, name }: { printed: Printed; name: SourceCardProps["name"] }) => (
  <Excerpt
    place={{
      id: printed.evidence.key,
      source: printed.paperId,
      anchor: {
        "@context": "http://www.w3.org/ns/anno.jsonld",
        type: "Annotation",
        target: { source: { sha256: printed.paperId }, selector: [{ type: "TextQuoteSelector", exact: printed.evidence.text }] },
      },
    }}
    resolution="approximate"
    source={{ sha256: printed.paperId, title: name(printed.paperId), cite: name(printed.paperId) }}
    noPageLabel={whereOf(printed.evidence)}
  />
);

/** A sourced value's popover: the value, how it was obtained and where it was printed, then Open passage and Explain this. */
export function SourceCard({ source, name, onOpenPassage, onExplain }: SourceCardProps) {
  const [first] = [...source.printed, ...source.rests];
  return (
    <div className="flex w-96 max-w-full flex-col gap-3 p-3 text-sm">
      <p className="flex flex-col gap-0.5">
        <span className="text-(--mc-ink-secondary)">
          {source.label}
          {source.paperId && ` · ${name(source.paperId)}`}
        </span>
        <span className="text-xl font-semibold tabular-nums">{source.value}</span>
      </p>
      <dl className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <dt className="font-medium">How it was obtained</dt>
          <dd>{source.how}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="font-medium">Where it was printed</dt>
          {source.printed.length > 0 ? (
            source.printed.map((printed) => (
              <dd key={printed.evidence.key}>
                <PrintedAt printed={printed} name={name} />
              </dd>
            ))
          ) : (
            <dd>{source.rests.length > 0 ? "No paper prints it." : "No paper prints it: the runner computed it from the studies."}</dd>
          )}
        </div>
        {source.rests.length > 0 && (
          <div className="flex flex-col gap-1">
            <dt className="font-medium">What the value rests on</dt>
            {source.rests.map((printed) => (
              <dd key={printed.evidence.key}>
                <PrintedAt printed={printed} name={name} />
              </dd>
            ))}
          </div>
        )}
      </dl>
      <div className="flex flex-wrap gap-2">
        {first && onOpenPassage && (
          <Button size="compact" variant="secondary" onClick={() => onOpenPassage(first)}>
            Open passage
          </Button>
        )}
        <Button size="compact" variant="secondary" onClick={onExplain}>
          Explain this
        </Button>
      </div>
    </div>
  );
}
