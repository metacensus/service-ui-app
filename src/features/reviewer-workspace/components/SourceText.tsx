"use client";

import type { ProvSource } from "../types";

/** The passage a citation quotes, as the run's input gives it, and where in the paper it sits. */
const SourceText = ({ source }: { source: ProvSource | null }) => {
  const quote = source?.quote.trim();
  if (!quote) {
    return <p className="text-sm text-muted-foreground">This value has no cited passage.</p>;
  }
  return (
    <figure className="border-l-4 border-mc-tone-caution-ink bg-mc-tone-caution-fill px-4 py-3">
      <figcaption className="text-xs font-bold uppercase text-mc-tone-caution-ink">
        {source?.location || "Cited passage"}
      </figcaption>
      <blockquote className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">{quote}</blockquote>
    </figure>
  );
};

export default SourceText;
