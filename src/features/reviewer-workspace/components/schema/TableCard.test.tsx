import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { KINDS } from "./kinds";
import { columnsLabel, TableCard } from "./TableCard";

const table = { name: "study_arm", title: "Study Arm", parent: undefined, children: [], rows: 212, columns: [] };
const column = (field: string, filled: boolean) => ({ field, name: field, printed: undefined, filled });
const render = (over: { opened?: boolean; selected?: boolean; rows?: number; columns?: ReturnType<typeof column>[] } = {}) =>
  renderToString(
    <TableCard opened={over.opened ?? false} selected={over.selected ?? false} table={{ ...table, rows: over.rows ?? table.rows, columns: over.columns ?? table.columns }} onSelect={() => undefined} />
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

  it("draws one tick per column, solid where filled, and names the strip with its counts", () => {
    const html = render({ columns: [column("a", true), column("b", false), column("c", true), column("d", false)] });
    expect(html).toContain('aria-label="4 fields, 2 never filled"');
    expect(html.match(/data-filled="true"/g)).toHaveLength(2);
    expect(html.match(/data-filled="false"/g)).toHaveLength(2);
    expect(html).toContain(KINDS.field.className);
  });

  it("says one field in the singular, and all filled when none is hollow", () => {
    expect(columnsLabel([{ filled: false }])).toBe("1 field, 1 never filled");
    expect(columnsLabel([{ filled: true }, { filled: true }])).toBe("2 fields, all filled");
  });
});
