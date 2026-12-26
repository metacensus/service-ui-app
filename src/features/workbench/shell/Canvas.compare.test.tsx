import { ToastProvider } from "@metacensus/library-ui";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { compareFixture } from "../compare/fixtures";
import { shelfOf } from "../shelf/fixtures";
import type { ShelfState } from "../shelf/useShelf";
import { draftFor } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";

const { mounted } = vi.hoisted(() => ({ mounted: [] as [string, unknown][] }));
vi.mock("../shelf/Shelf", () => ({
  default: ({ shelf, children }: { shelf: ShelfState; children: ReactNode }) => (mounted.push(["shelf", shelf.most]), children),
}));
vi.mock("../compare/Compare", () => ({ default: () => (mounted.push(["compare", undefined]), null) }));
vi.mock("../result/Result", () => ({ default: () => (mounted.push(["result", undefined]), null) }));

import Canvas from "./Canvas";

const { analyses } = compareFixture();

const render = (shelf: ShelfState) => {
  mounted.length = 0;
  const spec = { view: { content: draftFor("run-1", "s001") }, latest: undefined, isPending: false, error: null } as unknown as SpecHandle;
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Canvas topicId="t1" spec={spec} chat={{ fill: vi.fn(), explain: vi.fn() }} shelf={shelf} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return mounted;
};

describe("the canvas while results are compared", () => {
  it("mounts the comparison inside the Results section, in the result's place, as many at once as the shelf compares", () => {
    expect(render(shelfOf(analyses, analyses.slice(0, 2), 2))).toEqual([["shelf", 2], ["compare", undefined]]);
    expect(render(shelfOf(analyses, analyses.slice(0, 3), 3))).toEqual([["shelf", 3], ["compare", undefined]]);
  });

  it("mounts the result while nothing is compared", () => {
    expect(render(shelfOf(analyses))).toEqual([["shelf", 2], ["result", undefined]]);
  });
});
