import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TableCard } from "./TableCard";

const table = { name: "study_arm", title: "Study Arm", parent: undefined, children: [], rows: 212 };
const render = (over: { opened?: boolean; selected?: boolean; rows?: number } = {}) =>
  renderToString(
    <TableCard opened={over.opened ?? false} selected={over.selected ?? false} table={{ ...table, rows: over.rows ?? table.rows }} onSelect={() => undefined} />
  );

describe("TableCard", () => {
  it("shows the table's name and its rows with the unit, and nothing else", () => {
    const html = render();
    expect(html).toContain("Study Arm");
    expect(html).toContain("212 rows");
    expect(html).not.toContain("field");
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
});
