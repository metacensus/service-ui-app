import type { ColumnKind } from "../../model/schemaColumns";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COLUMN_KINDS } from "./kinds";
import { columnsLabel, StripLegend, TableCard } from "./TableCard";

const table = { name: "study_arm", title: "Study Arm", parent: undefined, children: [], rows: 212, columns: [], tickWidth: 3 };
const column = (field: string, filled: boolean, kind: ColumnKind = "text") => ({ field, name: field, printed: undefined, filled, kind });
const render = (over: { opened?: boolean; selected?: boolean; rows?: number; columns?: ReturnType<typeof column>[]; tickWidth?: number } = {}) =>
  renderToString(
    <TableCard opened={over.opened ?? false} selected={over.selected ?? false} table={{ ...table, rows: over.rows ?? table.rows, columns: over.columns ?? table.columns, tickWidth: over.tickWidth ?? table.tickWidth }} onSelect={() => undefined} />
  );

describe("TableCard", () => {
  it("shows the table's name and its rows with the unit, and no strip without columns", () => {
    const html = render();
    expect(html).toContain("Study Arm");
    expect(html).toContain("212 rows");
    expect(html).not.toContain("data-strip");
  });

  it("says one row in the singular", () => {
    expect(render({ rows: 1 })).toContain("1 row<");
  });

  it("names the table in a heading whose one button is pressed when selected", () => {
    expect(render()).toMatch(/<h2[^>]*><button[^>]*aria-pressed="false"/);
    expect(render({ selected: true })).toMatch(/aria-pressed="true"/);
  });

  it("marks selection more strongly than opening", () => {
    const opened = render({ opened: true });
    const selected = render({ selected: true });
    expect(opened).toContain("border-mc-blue-mid");
    expect(opened).not.toContain("mc-card-box]:ring-2");
    expect(selected).toContain("mc-card-box]:ring-mc-line-accent");
    expect(selected).not.toContain("border-mc-blue-mid");
  });

  it("draws one tick per column at the table's tick width, tall and solid where filled, short and hollow where not", () => {
    const html = render({ columns: [column("a", true), column("b", false), column("c", true), column("d", false)], tickWidth: 2.5 });
    expect(html.match(/data-filled="true"/g)).toHaveLength(2);
    expect(html.match(/data-filled="false"/g)).toHaveLength(2);
    expect(html.match(/width:2\.5px/g)).toHaveLength(4);
    expect(html.match(/h-3 bg-current/g)).toHaveLength(2);
    expect(html.match(/h-2 bg-current\/25 shadow-\[inset_0_0_0_1px_currentColor\]/g)).toHaveLength(2);
  });

  it("colours each tick by its column's kind", () => {
    const kinds = Object.keys(COLUMN_KINDS) as ColumnKind[];
    const html = render({ columns: kinds.map((kind) => column(kind, true, kind)) });
    for (const kind of kinds) expect(html).toMatch(new RegExp(`${COLUMN_KINDS[kind].className}[^"]*"[^>]*data-kind="${kind}"`));
  });

  it("names the strip with its counts and the kinds present, in a fixed order", () => {
    expect(columnsLabel([column("a", true, "text"), column("b", false, "key"), column("c", false, "text")])).toBe("3 fields, 2 never filled; 1 key field, 2 text");
    expect(columnsLabel([column("a", true, "number")])).toBe("1 field, all filled; 1 number");
  });

  it("keys every column kind and the hollow tick in words", () => {
    const html = renderToString(<StripLegend />);
    for (const { label, className } of Object.values(COLUMN_KINDS)) {
      expect(html).toContain(label);
      expect(html).toContain(className);
    }
    expect(html).toContain("never filled");
  });
});
