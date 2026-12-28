import type { ColumnKind } from "../../model/schemaColumns";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TAB_WIDTH } from "../../model/schemaLayout";
import { CARD_WIDTH } from "../../model/strip";
import { COLUMN_KINDS } from "./kinds";
import { columnsLabel, TableCard, TableDetails } from "./TableCard";

const table = { name: "study_arm", title: "Study Arm", parent: undefined, children: [], rows: 212, columns: [], tickWidth: 3 };
const column = (field: string, filled: boolean, kind: ColumnKind = "text") => ({ table: "sample", field, name: field, printed: undefined, filled, kind });
type Over = { opened?: boolean; selected?: boolean; rows?: number; columns?: ReturnType<typeof column>[]; tickWidth?: number; children?: string[] };
const render = (over: Over = {}) =>
  renderToString(
    <TableCard
      opened={over.opened ?? false}
      selected={over.selected ?? false}
      table={{ ...table, rows: over.rows ?? table.rows, columns: over.columns ?? table.columns, tickWidth: over.tickWidth ?? table.tickWidth, children: over.children ?? table.children }}
      onSelect={() => undefined}
      onToggle={() => undefined}
    />
  );
/** The outline's classes, from the one path drawn round card and tab. */
const outline = (html: string) => html.match(/<path class="([^"]*)"[^>]*data-outline/)![1];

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

  it("strokes one outline on the lines' scale: hairline at rest, blue opened, accent selected, and the pointer over either part hovers it", () => {
    const rest = outline(render());
    const opened = outline(render({ opened: true }));
    const selected = outline(render({ selected: true, opened: true }));
    expect(rest).toContain("stroke-mc-hairline [stroke-width:1]");
    expect(opened).toContain("stroke-mc-blue-mid [stroke-width:1.5]");
    expect(selected).toContain("stroke-mc-line-accent [stroke-width:3]");
    expect(selected).not.toContain("hover");
    for (const state of [rest, opened]) expect(state).toContain("group-has-[button:hover]/card:stroke-mc-ink-accent");
    expect(render()).toContain("mc-card-box]:border-transparent");
  });

  it("gives a parent a tab inside its outline, a grey chevron holding the count with no glyph, and a childless table none", () => {
    expect(render()).not.toContain("data-tab=");
    const html = render({ children: ["arm_dose"] });
    const tab = html.slice(html.lastIndexOf("<button", html.indexOf("data-tab=")), html.indexOf("</button>", html.indexOf("data-tab=")));
    expect(tab).toContain("clip-path:polygon(0 0, 76% 0, 100% 50%, 76% 100%, 0 100%)");
    expect(tab).toContain("bg-mc-tint-grey-fill");
    expect(tab).toContain("text-mc-ink-secondary");
    expect(tab).toContain('aria-expanded="false"');
    expect(tab).toContain('aria-label="Show the 1 child table of Study Arm"');
    expect(tab).toContain(">1<");
    for (const glyph of ["+", "−", "▸", "▾", "⌄"]) expect(tab).not.toContain(glyph);
    // The outline runs past the card's right edge to the tab's point.
    expect(html).toMatch(new RegExp(`<svg[^>]*width="${CARD_WIDTH + TAB_WIDTH}"`));
    expect(render()).toMatch(new RegExp(`<svg[^>]*width="${CARD_WIDTH}"`));
    expect(render({ children: ["arm_dose"], opened: true })).toContain('aria-label="Hide the 1 child table of Study Arm"');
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

  it("previews the table's whole title, its rows, and its strip in words: each kind present with its swatch and count, then the fields never filled", () => {
    const words = (columns: ReturnType<typeof column>[]) =>
      renderToString(<TableDetails table={{ ...table, columns }} />)
        .replace(/<!-- -->/g, "")
        .replace(/<[^>]+>/g, "|")
        .split("|")
        .filter(Boolean);
    expect(words([column("a", true, "key"), column("b", false, "text"), column("c", false, "text")])).toEqual(["Study Arm", "Rows", "212 rows", "key field", "1 field", "text", "2 fields", "Never filled", "2 fields"]);
    expect(words([column("a", true, "number")])).toEqual(["Study Arm", "Rows", "212 rows", "number", "1 field", "Never filled", "0 fields"]);
    expect(words([])).toEqual(["Study Arm", "Rows", "212 rows"]);
    const html = renderToString(<TableDetails table={{ ...table, columns: [column("a", true, "term")] }} />);
    expect(html).toContain(COLUMN_KINDS.term.className);
  });
});
