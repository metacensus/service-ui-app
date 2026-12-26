import type { Result } from "@metacensus/library-api";
import { Preview } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";

import type { Column } from "../../model/schemaColumns";
import { shownOf, type CellShown } from "../../model/schemaMarks";
import type { Level } from "../../model/schemaRows";
import { KindIcon, KINDS } from "./kinds";
import { ShownText } from "./RowPanel";

/** The ring a focused cell, head or paper draws. */
export const FOCUS = "outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mc-ink-accent";

/** What a cell's preview shows: its column's head, its mark in words, and everything the side panel says of it. */
function CellDetails({ head, shown }: { head: string; shown: CellShown }) {
  const { Icon, className, label } = KINDS[shown.mark];
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-xs font-medium">{head}</span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground [--mc-icon-size:14px]">
        <Icon className={className} />
        {label}
      </span>
      <span className="break-words">
        <ShownText full shown={shown} />
      </span>
    </div>
  );
}

/**
 * One cell of a rows grid at a level: a filled cell is a button drawing its
 * mark, then its words past Marks on one clipped line, which previews the whole
 * cell; an empty cell, or one with no `row` to read, draws nothing. `head`
 * names its column in the preview, and `ruled` draws a rule before it. `col`
 * and `tabIndex` place it in the grid's roving focus, and `onPress` is a
 * click, Enter or Space on its button.
 */
export function RowCell({
  row,
  column,
  head,
  level,
  labels,
  currentId,
  col,
  tabIndex,
  ruled = false,
  onPress,
}: {
  row: Result["rows"][number] | undefined;
  column: Column;
  head: string;
  level: Level;
  labels: Map<string, string>;
  currentId: (vocabulary: string, id: string) => string;
  col: number;
  tabIndex: number;
  ruled?: boolean;
  onPress: () => void;
}) {
  const shown = row && shownOf(row, column, labels, currentId);
  const rule = ruled && "border-l border-mc-line";
  if (!shown) return <span className={cn(FOCUS, rule)} data-col={col} role="gridcell" tabIndex={tabIndex} />;
  return (
    <span className={cn("flex min-w-0", rule)} role="gridcell">
      <Preview details={<CellDetails head={head} shown={shown} />}>
        <button
          className={`flex h-full w-full min-w-0 cursor-pointer items-center gap-1.5 whitespace-nowrap bg-transparent px-2 text-left [--mc-icon-size:14px] ${FOCUS}`}
          data-col={col}
          tabIndex={tabIndex}
          type="button"
          onClick={onPress}
        >
          <KindIcon className="shrink-0" of={shown.mark} />
          {level > 0 && (
            <span className="min-w-0 truncate">
              <ShownText full={level === 2} shown={shown} />
            </span>
          )}
        </button>
      </Preview>
    </span>
  );
}
