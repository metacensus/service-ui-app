import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { FOLDS_PAST, PapersFilter, shownOf } from "./PapersFilter";

const ids = (count: number) => Array.from({ length: count }, (_, i) => `p${i + 1}`);
const render = (paperIds: string[], shown: string[]) =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <PapersFilter topicId="t1" paperIds={paperIds} shown={new Set(shown)} onChange={() => undefined} />
    </QueryClientProvider>
  );

describe("shownOf", () => {
  const left = { frameKey: "a", ids: new Set(["p2"]) };

  it("shows every paper but those left out of this frame", () => {
    expect([...shownOf(left, "a", ["p1", "p2", "p3"])]).toEqual(["p1", "p3"]);
  });

  it("shows a paper that arrives later", () => {
    expect([...shownOf(left, "a", ["p1", "p2", "p3", "p4"])]).toEqual(["p1", "p3", "p4"]);
  });

  it("starts again from all of a different frame's papers", () => {
    expect([...shownOf(left, "b", ["p1", "p2", "p3"])]).toEqual(["p1", "p2", "p3"]);
  });
});

describe("PapersFilter", () => {
  it("heads a few papers with the count and unit, one checkbox each, ticked where shown", () => {
    const html = render(ids(3), ["p1", "p3"]);
    expect(html).toContain("Papers · 2 of 3 shown");
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html.match(/checked=""/g)).toHaveLength(2);
  });

  it("folds past the limit into a popover opened from the heading", () => {
    const html = render(ids(FOLDS_PAST + 1), ids(FOLDS_PAST + 1));
    expect(html).toContain(`Papers · ${FOLDS_PAST + 1} of ${FOLDS_PAST + 1} shown`);
    expect(html).not.toContain('type="checkbox"');
  });

  it("draws nothing for a frame with no papers", () => {
    expect(render([], [])).toBe("");
  });
});
