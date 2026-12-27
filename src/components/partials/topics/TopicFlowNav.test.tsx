import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ExtractionTab } from "@/features/extraction";
import { CURRENT, OTHER, TopicFlowNavView } from "./TopicFlowNav";

const render = async (
  analysis?: Record<string, string | number>,
  run?: string,
  path = "/topics/t1/topic-dashboard",
  extraction?: ExtractionTab
) => {
  const root = createRootRoute({
    component: () => <TopicFlowNavView topicId="t1" pathname={path} analysis={analysis} run={run} extraction={extraction} />,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
};

const analysisHref = (html: string) => /href="([^"]*topic-analysis[^"]*)"/.exec(html)?.[1];

const links = async (pathname: string) => {
  const html = await render(undefined, undefined, pathname);
  return [...html.matchAll(/<a [^>]*class="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, classes, name]) => ({ name, classes }));
};

describe("TopicFlowNavView", () => {
  it("links Analysis to the kept list address", async () => {
    expect(analysisHref(await render({ view: "status" }))).toMatch(/\/topics\/t1\/topic-analysis\?view=status$/);
  });

  it("links Extraction and Analysis to the named run", async () => {
    const html = await render({ view: "status" }, "r2");
    expect(analysisHref(html)).toMatch(/topic-analysis\?view=status&(amp;)?run=r2$/);
    expect(/href="([^"]*topic-review[^"]*)"/.exec(html)?.[1]).toMatch(/\?run=r2$/);
  });

  it("links Extraction to the tab last used there, keeping the run", async () => {
    const href = (html: string) => /href="([^"]*topic-review[^"]*)"/.exec(html)?.[1];
    expect(href(await render(undefined, undefined, undefined, "data"))).toMatch(/\/topic-review\/data$/);
    expect(href(await render(undefined, "r2", undefined, "data"))).toMatch(/\/topic-review\/data\?run=r2$/);
    expect(href(await render(undefined, undefined, undefined, "review"))).toMatch(/\/topic-review$/);
  });

  it("links Analysis to the bare address when none is kept", async () => {
    expect(analysisHref(await render())).toMatch(/\/topics\/t1\/topic-analysis$/);
  });

  it("marks the current stage alone, and draws a stage before it as it draws one after", async () => {
    const drawn = await links("/topics/t1/topic-analysis");
    expect(drawn.filter((l) => l.classes.includes(CURRENT)).map((l) => l.name)).toEqual(["Analysis"]);
    for (const name of ["Dashboard", "Papers", "Extraction", "Workbench", "Statements"])
      expect(drawn.find((l) => l.name === name)!.classes).toContain(OTHER);
  });
});
