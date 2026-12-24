import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { PapersFilter, shownOf } from "./PapersFilter";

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
  it("heads any number of papers with the count and unit, the checkboxes held in a popover", () => {
    for (const count of [3, 40]) {
      const html = render(ids(count), ids(count));
      expect(html).toContain(`Papers · ${count} of ${count} shown`);
      expect(html).not.toContain('type="checkbox"');
    }
  });

  it("draws nothing for a frame with no papers", () => {
    expect(render([], [])).toBe("");
  });
});
