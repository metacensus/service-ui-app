import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";

import { COLUMN_KINDS, Details, KINDS, KindIcon, KindTip } from "./kinds";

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
    const html = renderToString(<KindTip of="waiting" />);
    expect(html).toContain(`aria-label="${KINDS.waiting.label}"`);
    expect(html).toContain('tabindex="-1"');
  });

  it("words a gap as a gap, whether or not it gives a reason", () => {
    expect(KINDS.gap.label).toBe("gap");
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

  describe("Details", () => {
    const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|").split("|").filter(Boolean);

    it("shows a thing's whole name, then its facts as key and value rows, the kind first", () => {
      const html = renderToString(
        <Details name="a_very_long_field_name" of="wording" rows={[["Read by", "2 fields"]]} />
      );
      expect(words(html)).toEqual(["a_very_long_field_name", "Kind", KINDS.wording.label, "Read by", "2 fields"]);
      expect(html.match(/<dt/g)).toHaveLength(2);
      expect(html.match(/<dd/g)).toHaveLength(2);
      const kind = html.match(/data-details-kind="">(.*?)<\/dd>/)![1];
      expect(kind).toMatch(/<svg[^>]*aria-hidden="true"/);
      expect(kind).toContain(KINDS.wording.className);
      expect(kind).not.toContain("role=");
    });

    it("stacks no kind, count or detail as lines of their own", () => {
      const html = renderToString(<Details name="x" of="field" rows={[["Rows", "3 rows"]]} />);
      expect(html).not.toMatch(/<span[^>]*data-details-kind/);
      expect(html.match(/<dl/g)).toHaveLength(1);
    });

    it("words a column kind from COLUMN_KINDS, drawn as its strip's swatch", () => {
      const html = renderToString(<Details column="term" name="grade" />);
      expect(words(html)).toEqual(["grade", "Kind", COLUMN_KINDS.term.label]);
      expect(html).toContain(`bg-current ${COLUMN_KINDS.term.className}`);
      expect(html).not.toContain("<svg");
    });

    it("takes every word of a mark from KINDS", () => {
      for (const of of all) expect(words(renderToString(<Details name="x" of={of} />))).toEqual(["x", "Kind", KINDS[of].label]);
    });

    it("goes from the name straight to its rows for a thing with no kind, and keeps children after them", () => {
      const html = renderToString(<Details name="Sample" rows={[["Rows", "12 rows"]]}><span>Note</span></Details>);
      expect(words(html)).toEqual(["Sample", "Rows", "12 rows", "Note"]);
      expect(html).not.toContain("data-details-kind");
    });
  });
});
