import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopicFlowNavView } from "./TopicFlowNav";

const render = async (analysis?: Record<string, string | number>) => {
  const path = "/topics/t1/topic-dashboard";
  const root = createRootRoute({ component: () => <TopicFlowNavView topicId="t1" pathname={path} analysis={analysis} /> });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
};

const analysisHref = (html: string) => /href="([^"]*topic-analysis[^"]*)"/.exec(html)?.[1];

describe("TopicFlowNavView", () => {
  it("links Analysis to the kept list address", async () => {
    expect(analysisHref(await render({ view: "status" }))).toMatch(/\/topics\/t1\/topic-analysis\?view=status$/);
  });

  it("links Analysis to the bare address when none is kept", async () => {
    expect(analysisHref(await render())).toMatch(/\/topics\/t1\/topic-analysis$/);
  });
});
