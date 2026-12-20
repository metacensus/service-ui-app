import { SearchInput } from "@metacensus/library-ui";
import { cn } from "@/lib/utils";
import type { SchemaDiagramNode } from "../../model/schemaDiagram";

type LabelNodeData = Extract<SchemaDiagramNode, { kind: "label" }>;

const papersOf = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "paper" : "papers"}`;

/** A label's node: its name, and under it the papers using it; a label no paper uses is dashed and quiet. */
export function LabelNode({ node, selected, onPick }: { node: LabelNodeData; selected: boolean; onPick: () => void }) {
  const unused = node.papers === 0;
  return (
    <button
      aria-pressed={selected}
      className={cn(
        "flex min-h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-[10px] border px-2 py-2.5 text-center font-mono text-[13px] font-semibold leading-[1.5] shadow-sm transition-colors [overflow-wrap:anywhere] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:px-4 md:py-3",
        selected
          ? "border-current bg-mc-tint-blue-fill text-mc-tint-blue-ink"
          : unused
            ? "border-dashed border-muted-foreground/60 bg-white text-muted-foreground hover:border-mc-blue-mid"
            : "border-border bg-white text-foreground hover:border-mc-blue-mid"
      )}
      data-label={node.key}
      type="button"
      onClick={onPick}
    >
      {node.label}{" "}
      {!!node.papers && (
        <span className="font-sans text-xs font-normal tabular-nums text-muted-foreground">{papersOf(node.papers)}</span>
      )}
    </button>
  );
}

/** The search of a section's long vocabularies. */
export function LabelSearch({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  return (
    <div className="mt-2" data-obstacle>
      <SearchInput aria-label="Search labels" placeholder="Search labels" value={query} onChange={onChange} className="md:w-64" />
    </div>
  );
}

/** Under a part's nodes: the disclosure of the labels held back, and what a cap left out. */
export function LabelPartFoot({
  held,
  hidden,
  open,
  counting,
  onToggle,
}: {
  held: number;
  hidden: number;
  open: boolean;
  counting: boolean;
  onToggle: () => void;
}) {
  const what = counting ? "not counted yet" : "not used by any paper";
  return (
    <>
      {held > 0 && (
        <button
          aria-expanded={open}
          className="relative mt-2 block w-fit cursor-pointer border-b border-dotted border-mc-ink-secondary bg-transparent p-0 text-xs text-foreground hover:border-mc-blue-mid hover:text-mc-tint-blue-ink focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          data-obstacle
          type="button"
          onClick={onToggle}
        >
          {`${held.toLocaleString("en-US")} ${what}`}
        </button>
      )}
      {hidden > 0 && (
        <p className="mt-2 text-xs text-muted-foreground" data-obstacle>
          {`${hidden.toLocaleString("en-US")} more match; type more to narrow`}
        </p>
      )}
    </>
  );
}
