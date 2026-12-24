import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopicFlowNavView } from "./TopicFlowNav";

const render = async (analysis?: Record<string, string | number>, run?: string) => {
  const path = "/topics/t1/topic-dashboard";
  const root = createRootRoute({ component: () => <TopicFlowNavView topicId="t1" pathname={path} analysis={analysis} run={run} /> });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
};

const analysisHref = (html: string) => /href="([^"]*topic-analysis[^"]*)"/.exec(html)?.[1];

describe("TopicFlowNavView", () => {
  it("links Analysis to the kept list address", async () => {
    expect(analysisHref(await render({ view: "status" }))).toMatch(/\/topics\/t1\/topic-analysis\?view=status$/);
  });

  it("links Extraction and Analysis to the named run", async () => {
    const html = await render({ view: "status" }, "r2");
    expect(analysisHref(html)).toMatch(/topic-analysis\?view=status&(amp;)?run=r2$/);
    expect(/href="([^"]*topic-review[^"]*)"/.exec(html)?.[1]).toMatch(/\?run=r2$/);
  });

  it("links Analysis to the bare address when none is kept", async () => {
    expect(analysisHref(await render())).toMatch(/\/topics\/t1\/topic-analysis$/);
  });
});
