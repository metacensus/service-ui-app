import { cn } from "@/lib/utils";
import type { SchemaDiagramNode } from "../../model/schemaDiagram";

type LabelNodeData = Extract<SchemaDiagramNode, { kind: "label" }>;

/** A label's node: its name, and under it the papers using it; a label no paper uses is dashed and quiet. */
export function LabelNode({ node, selected, onPick }: { node: LabelNodeData; selected: boolean; onPick: () => void }) {
  const unused = node.papers === 0;
  return (
    <button
      aria-label={node.papers ? `${node.label} ${node.papers} ${node.papers === 1 ? "paper" : "papers"}` : undefined}
      aria-pressed={selected}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-0.5 rounded-[10px] border px-2 py-2.5 text-center font-mono text-[13px] font-semibold leading-[1.5] shadow-sm transition-colors [overflow-wrap:anywhere] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:px-4 md:py-3",
        !unused && "min-h-[60px]",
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
      {!!node.papers && <span className="font-sans text-xs font-normal tabular-nums text-muted-foreground">{node.papers.toLocaleString("en-US")}</span>}
    </button>
  );
}
