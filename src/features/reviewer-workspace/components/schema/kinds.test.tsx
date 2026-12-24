import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";

import { COLUMN_KINDS, KINDS, KindIcon, KindTip } from "./kinds";

const all = Object.keys(KINDS) as (keyof typeof KINDS)[];
const marks = ["read", "printed", "waiting", "gap", "number", "text"] as const;

describe("schema kinds", () => {
  it("names each kind and mark for a reader and keeps the 16 grid", () => {
    for (const of of all) {
      const html = renderToString(<KindIcon of={of} />);
      expect(html).toContain(`aria-label="${KINDS[of].label}"`);
      expect(html).toContain('viewBox="0 0 16 16"');
      expect(html).toContain('stroke-width="1.5"');
    }
  });

  it("leaves an unlabelled icon as decoration", () => {
    const { Icon } = KINDS.field;
    const html = renderToString(<Icon />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("role=");
  });

  it("names a tipped icon by its kind's label and keeps it out of the Tab order", () => {
    const html = renderToString(<KindTip id="x" of="waiting" />);
    expect(html).toContain(`aria-label="${KINDS.waiting.label}"`);
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('id="x"');
  });

  it("draws the six marks differently", () => {
    const drawn = marks.map((m) => renderToString(<KindIcon of={m} />).replace(/aria-label="[^"]*"|class="[^"]*"/g, ""));
    expect(new Set(drawn).size).toBe(marks.length);
  });

  it("words and colours each column kind apart", () => {
    const entries = Object.values(COLUMN_KINDS);
    expect(entries.map((e) => e.label)).toEqual(["key field", "vocabulary field", "computed field", "number", "text"]);
    expect(new Set(entries.map((e) => e.className)).size).toBe(entries.length);
  });
});
