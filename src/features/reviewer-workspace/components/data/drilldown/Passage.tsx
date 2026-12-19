// A passage of the paper as a button that opens it in the PDF: the source cards of a value and the passages of a rule.

import { FileText } from "lucide-react";
import { type ProvSource } from "@/features/reviewer-workspace/types";

/** Location quality, in words. */
const RESOLUTION_WORDS: Record<string, string> = {
  exact: "exact quote match",
  partial_quote: "partial quote match",
  table_region: "table region",
  figure_region: "figure region",
  page_only: "page only — quote not located on the page",
  not_resolved_for_demo: "location not resolved",
};

/** A quote copied from a markdown table row ("| a | b | c |") reads as cells, not pipes. */
function Quote({ text }: { text: string }) {
  const trimmed = text.trim();
  if (!trimmed)
    return (
      <span className="italic text-muted-foreground">No quote recorded</span>
    );
  if (trimmed.startsWith("|")) {
    const cells = trimmed
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    return (
      <span className="flex flex-wrap gap-1">
        {cells.map((cell, index) => (
          <span
            key={index}
            className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[12px] text-foreground"
          >
            {cell}
          </span>
        ))}
      </span>
    );
  }
  return <span>“{trimmed}”</span>;
}

export function SourceCard({
  source,
  index,
  total,
  active,
  note,
  onSelect,
}: {
  source: ProvSource;
  index: number;
  total: number;
  active: boolean;
  note?: string;
  onSelect: (button: HTMLElement) => void;
}) {
  // Multi-source captions follow the Chat and Review page pattern
  // (`Source i of N · {location} · article page {page}`); a single source
  // keeps the mock-up's caption. The rest (resolution words, cell, note) is
  // unchanged.
  // A source the API gives has no page (0): its location stands for it.
  const page = source.page ? `article page ${source.page}` : null;
  const where = [
    total > 1
      ? [`Source ${index + 1} of ${total}`, source.location, page]
          .filter(Boolean)
          .join(" · ")
      : source.page
        ? `Page ${source.page}`
        : source.location,
    RESOLUTION_WORDS[source.resolution ?? ""] ?? source.resolution,
    source.cell ? `cell ${source.cell.row} × ${source.cell.column}` : null,
    note,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      onClick={(event) => onSelect(event.currentTarget)}
      aria-pressed={active}
      className={`block w-full rounded-md border px-3 py-2.5 text-left text-sm leading-6 text-foreground transition-colors ${
        active
          ? "border-mc-line-accent bg-secondary"
          : "hover:border-mc-line-accent hover:bg-secondary/50"
      }`}
    >
      <Quote text={source.quote ?? ""} />
      <span className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
        <span
          className={`text-xs leading-4 ${source.resolution === "page_only" ? "text-amber-800" : "text-muted-foreground"}`}
        >
          {where}
        </span>
        <ShowInPaper active={active} />
      </span>
    </button>
  );
}

/** What pressing a passage does, and that it is what the paper is showing now; it says nothing of whether the paper finds the passage. */
export function ShowInPaper({ active }: { active: boolean }) {
  return (
    <span className="flex items-center gap-1 text-xs font-semibold leading-4 text-mc-ink-accent">
      {!active && <FileText aria-hidden className="h-3.5 w-3.5" />}
      {active ? "Showing in paper" : "Show in paper"}
    </span>
  );
}

/** A passage the page already shows, as one short line that opens it, with no quote; the quote is said to a screen reader, so the line names its passage. */
export function PassageLink({
  source,
  label,
  active,
  onSelect,
}: {
  source: ProvSource;
  /** Where the passage shows: "Used source 2". */
  label: string;
  active: boolean;
  onSelect: (button: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => onSelect(event.currentTarget)}
      aria-pressed={active}
      className={`flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-md border px-3 py-1.5 text-left text-sm text-foreground transition-colors ${
        active
          ? "border-mc-line-accent bg-secondary"
          : "hover:border-mc-line-accent hover:bg-secondary/50"
      }`}
    >
      <span>
        {label}
        <span className="sr-only">: “{source.quote?.trim() || "No quote recorded"}”</span>
      </span>
      <ShowInPaper active={active} />
    </button>
  );
}
