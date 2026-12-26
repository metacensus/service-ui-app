import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { Button, Checkbox, CloseIcon, counted, IconButton } from "@metacensus/library-ui";

import type { CellShown } from "../../model/schemaMarks";
import { KINDS, KindTip } from "./kinds";

/** A cell's words: a value's label plain, a wording quoted in its tone, a gap's reason muted, a number or text as printed. Short leaves out a read value's wording, and says nothing of a gap with no reason. */
export function ShownText({ shown, full }: { shown: CellShown; full: boolean }) {
  const wording = shown.mark === "read" && !full ? undefined : shown.wording;
  return (
    <>
      {shown.label !== undefined && <span>{shown.label}</span>}
      {wording ? <span className={`${KINDS.wording.className}${shown.label === undefined ? "" : " ml-1.5"}`}>“{wording}”</span> : null}
      {shown.mark === "gap" && <span className="text-muted-foreground">{shown.reason || (full ? "no reason given" : "")}</span>}
      {shown.text !== undefined && <span>{shown.text}</span>}
    </>
  );
}

/** A pinned row: its name, and whether a filter hides it from the grid. */
type TrayRow = { id: string; name: string; hidden: boolean };
/** A field of the pinned rows: its head, each row's cell, and whether they read differently. */
type TrayLine = { id: string; head: string; cells: (CellShown | undefined)[]; differs: boolean };
/** A pinned column, by its head. */
type TrayColumn = { id: string; head: string };
/** The grid's rows in view, by their places among its rows, each with its cell in every pinned column. */
export type TrayView = { from: number; to: number; of: number; rows: { id: string; name: string; cells: (CellShown | undefined)[] }[] };

/** In rem: the rows pane's first column, the columns pane's, and each pin's. */
const FIRST_ROWS = 9;
const FIRST_COLUMNS = 10;
const EACH = 16;
const UNPIN = "size-6 shrink-0 [--mc-icon-size:14px]";

/** The width the tray asks for, in rem: the wider pane's, a first column and one per pin. */
const needOf = (rows: number, columns: number) => Math.max(rows > 0 ? FIRST_ROWS + EACH * rows : 0, columns > 0 ? FIRST_COLUMNS + EACH * columns : 0);

/** A cell at full text: its mark, named on hover, then its words, wrapping. */
function Cell({ shown }: { shown: CellShown | undefined }) {
  if (!shown) return null;
  return (
    <span className="flex items-start gap-1.5 [--mc-icon-size:14px]">
      <span className="mt-0.5 flex shrink-0">
        <KindTip of={shown.mark} />
      </span>
      <span className="min-w-0 break-words">
        <ShownText full shown={shown} />
      </span>
    </span>
  );
}

/** A pin's head in the tray: its name, what else it says, and its unpin button. */
function PinHead({ name, note, onUnpin }: { name: string; note?: string; onUnpin: (event: MouseEvent<HTMLElement>) => void }) {
  return (
    <th className="sticky top-0 bg-background p-1.5 text-left align-top font-medium" scope="col">
      <span className="flex items-start gap-1">
        <span className="min-w-0 flex-1 break-words">
          {name}
          {note && <span className="block font-normal text-muted-foreground">{note}</span>}
        </span>
        <IconButton className={UNPIN} data-unpin="" icon={<CloseIcon />} label={`Unpin ${name}`} variant="text" onClick={onUnpin} />
      </span>
    </th>
  );
}

type Props = {
  rows: TrayRow[];
  lines: TrayLine[];
  columns: TrayColumn[];
  view: TrayView;
  only: boolean;
  onOnly: (only: boolean) => void;
  onUnpinRow: (index: number) => void;
  onUnpinColumn: (index: number) => void;
  onClear: () => void;
};

/**
 * The compare tray: pinned rows side by side, a line per field some row fills,
 * at full text; and pinned columns read over the grid's rows in view. With two
 * or more pinned rows, a line whose cells read differently says so, and "Only
 * fields that differ" leaves those alone. An unpin moves focus to the next
 * unpin button, or the one before it when it was the last.
 */
export function CompareTray({ rows, lines, columns, view, only, onOnly, onUnpinRow, onUnpinColumn, onClear }: Props) {
  const tray = useRef<HTMLElement>(null);
  const refocus = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (refocus.current === undefined) return;
    const buttons = tray.current?.querySelectorAll<HTMLElement>("[data-unpin]") ?? [];
    buttons[Math.min(refocus.current, buttons.length - 1)]?.focus();
    refocus.current = undefined;
  });
  const unpin = (then: () => void) => (event: MouseEvent<HTMLElement>) => {
    refocus.current = [...(tray.current?.querySelectorAll("[data-unpin]") ?? [])].indexOf(event.currentTarget);
    then();
  };
  const comparing = rows.length > 1;
  const differing = lines.filter((line) => line.differs);
  const shown = only && comparing ? differing : lines;

  return (
    <section aria-label="Compare" className="flex min-h-0 shrink-0 flex-col gap-2 text-sm" data-testid="compare-tray" ref={tray} style={{ width: `min(max(18rem, ${needOf(rows.length, columns.length)}rem), 55%)` }}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="text-sm font-medium">
          Compare{" "}
          <span aria-live="polite" className="font-normal text-muted-foreground">
            · {counted(rows.length, "row")} · {counted(columns.length, "column")} pinned
          </span>
        </h3>
        {comparing && (
          <span className="flex items-center gap-2">
            <Checkbox checked={only} className="text-xs" label="Only fields that differ" onChange={(event) => onOnly(event.target.checked)} />
            <span className="text-xs text-muted-foreground" data-testid="differing">
              {differing.length} of {counted(lines.length, "field")}
            </span>
          </span>
        )}
        {rows.length + columns.length > 1 && (
          <Button size="compact" variant="text" onClick={onClear}>
            Clear the tray
          </Button>
        )}
      </div>
      {rows.length > 0 && (
        <div className="min-h-0 flex-1 basis-0 overflow-auto rounded-md border border-mc-line" data-pane="rows">
          <table className="table-fixed border-collapse text-xs" style={{ width: `${FIRST_ROWS + EACH * rows.length}rem` }}>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-10 bg-background p-1.5 text-left align-top font-medium" scope="col" style={{ width: `${FIRST_ROWS}rem` }}>
                  Field
                </th>
                {rows.map((row, i) => (
                  <PinHead key={row.id} name={row.name} note={row.hidden ? "Hidden by a filter" : undefined} onUnpin={unpin(() => onUnpinRow(i))} />
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((line) => (
                <tr className="border-t border-mc-line" data-field={line.id} key={line.id}>
                  <th className="sticky left-0 bg-background p-1.5 text-left align-top font-normal text-muted-foreground" scope="row">
                    <span className="break-words">{line.head}</span>
                    {comparing && line.differs && <span className="block font-medium text-mc-ink-accent">differs</span>}
                  </th>
                  {line.cells.map((cell, i) => (
                    <td className="p-1.5 align-top" key={rows[i].id}>
                      <Cell shown={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="p-1.5 text-muted-foreground">{lines.length > 0 ? "No field differs among these rows." : `${rows.length === 1 ? "This row has" : "These rows have"} no field to show.`}</p>}
        </div>
      )}
      {columns.length > 0 && (
        <div className="flex min-h-0 flex-1 basis-0 flex-col gap-1" data-pane="columns">
          <p className="text-xs text-muted-foreground">
            {view.rows.length > 0 ? `Rows ${view.from.toLocaleString("en-US")}–${view.to.toLocaleString("en-US")} of ${view.of.toLocaleString("en-US")} in view` : "No row is in view."}
          </p>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-mc-line">
            <table className="table-fixed border-collapse text-xs" style={{ width: `${FIRST_COLUMNS + EACH * columns.length}rem` }}>
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-10 bg-background p-1.5 text-left align-top font-medium" scope="col" style={{ width: `${FIRST_COLUMNS}rem` }}>
                    Paper
                  </th>
                  {columns.map((column, i) => (
                    <PinHead key={column.id} name={column.head} onUnpin={unpin(() => onUnpinColumn(i))} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <tr className="border-t border-mc-line" data-viewed="" key={row.id}>
                    <th className="sticky left-0 bg-background p-1.5 text-left align-top font-normal" scope="row">
                      <span className="break-words">{row.name}</span>
                    </th>
                    {row.cells.map((cell, i) => (
                      <td className="p-1.5 align-top" key={columns[i].id}>
                        <Cell shown={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
