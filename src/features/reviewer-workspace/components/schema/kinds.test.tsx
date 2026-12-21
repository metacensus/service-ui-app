import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";

import { KIND_LABEL, MARK_LABEL, KindIcon, MarkIcon, MARK_ICON, type Kind, type Mark } from "./kinds";

const kinds = Object.keys(KIND_LABEL) as Kind[];
const marks = Object.keys(MARK_LABEL) as Mark[];

describe("schema kinds", () => {
  it("names each kind and mark for a reader and keeps the 16 grid", () => {
    for (const kind of kinds) {
      const html = renderToString(<KindIcon kind={kind} />);
      expect(html).toContain(`aria-label="${KIND_LABEL[kind]}"`);
      expect(html).toContain('viewBox="0 0 16 16"');
      expect(html).toContain('stroke-width="1.5"');
    }
    for (const mark of marks) {
      expect(renderToString(<MarkIcon mark={mark} />)).toContain(`aria-label="${MARK_LABEL[mark]}"`);
    }
  });

  it("draws the six marks differently", () => {
    const drawn = marks.map((m) => {
      const Icon = MARK_ICON[m];
      return renderToString(<Icon />);
    });
    expect(new Set(drawn).size).toBe(marks.length);
  });
});
