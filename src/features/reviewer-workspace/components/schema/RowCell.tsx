import type { Result } from "@metacensus/library-api";
import { Preview, type RunTerms } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";

import type { Column } from "../../model/schemaColumns";
import { shownOf } from "../../model/schemaMarks";
import type { Level } from "../../model/schemaRows";
import { Details, KindIcon } from "./kinds";
import { ShownText } from "./CompareTray";

/** The ring a focused cell, head or paper draws. */
export const FOCUS = "outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mc-ink-accent";

/**
 * One cell of a rows grid at a level: a filled cell is a button drawing its
 * mark, then its words past Marks on one clipped line, which previews the whole
 * cell as `Details`; an empty cell, or one with no `row` to read, draws nothing.
 * `head` names its column in the preview, and `ruled` draws a rule before it.
 * `col` and `tabIndex` place it in the grid's roving focus.
 */
export function RowCell({
  row,
  column,
  head,
  level,
  terms,
  col,
  tabIndex,
  ruled = false,
}: {
  row: Result["rows"][number] | undefined;
  column: Column;
  head: string;
  level: Level;
  terms: RunTerms;
  col: number;
  tabIndex: number;
  ruled?: boolean;
}) {
  const shown = row && shownOf(row, column, terms);
  const rule = ruled && "border-l border-mc-line";
  if (!shown) return <span className={cn(FOCUS, rule)} data-col={col} role="gridcell" tabIndex={tabIndex} />;
  return (
    <span className={cn("flex min-w-0", rule)} role="gridcell">
      <Preview
        details={
          <Details
            name={head}
            of={shown.mark}
            rows={[
              [
                "Value",
                <span className="break-words" key="value">
                  <ShownText full shown={shown} />
                </span>,
              ],
            ]}
          />
        }
      >
        <button
          className={`flex h-full w-full min-w-0 cursor-default items-center gap-1.5 whitespace-nowrap bg-transparent px-2 text-left [--mc-icon-size:14px] ${FOCUS}`}
          data-col={col}
          tabIndex={tabIndex}
          type="button"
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
