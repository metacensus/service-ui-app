import { topicFlowStages } from "@/components/partials/topics/topicFlow";
import { describe, expect, it } from "vitest";
import { pagesOf } from "./pages";

describe("pagesOf", () => {
  it("holds every page of the topic's flow", () => {
    const pages = Object.values(pagesOf("t1")).filter((page) => typeof page === "string");
    for (const stage of topicFlowStages("t1")) expect(pages, stage.name).toContain(stage.href);
  });

  it("writes each page under its topic", () => {
    const pages = pagesOf("t2");
    expect(pages.papers).toBe("/topics/t2/topic-papers");
    expect(pages.paper("p7")).toBe("/topics/t2/topic-papers/p7");
    expect(pages.question("q1")).toBe("/topics/t2/topic-analysis/questions/q1");
  });
});
