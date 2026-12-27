import { topicFlowStages } from "@/components/partials/topics/topicFlow";
import { describe, expect, it } from "vitest";
import { pagesOf } from "./pages";

describe("pagesOf", () => {
  it("holds every page of the topic's flow", () => {
    const pages = Object.values(pagesOf("t1", "data")).filter((page) => typeof page === "string");
    for (const stage of topicFlowStages("t1", {}, undefined, "data")) expect(pages, stage.name).toContain(stage.href);
  });

  it("opens Extraction where the flow nav does by default", () => {
    expect(topicFlowStages("t1", {}, undefined, "review")).toContainEqual(expect.objectContaining({ href: pagesOf("t1").extraction }));
  });

  it("builds the flow nav's Extraction link through the same default", () => {
    expect(topicFlowStages("t1")[1].href).toBe(pagesOf("t1").extraction);
  });

  it("opens Extraction on Review unless a tab is named", () => {
    expect(pagesOf("t2").extraction).toBe("/topics/t2/topic-review");
    expect(pagesOf("t2", "data").extraction).toBe("/topics/t2/topic-review/data");
  });

  it("writes each page under its topic", () => {
    const pages = pagesOf("t2");
    expect(pages.papers).toBe("/topics/t2/topic-papers");
    expect(pages.members).toBe("/topics/t2/topic-members");
    expect(pages.protocol).toBe("/topics/t2/topic-protocol");
    expect(pages.paper("p7")).toBe("/topics/t2/topic-papers/p7");
    expect(pages.question("q1")).toBe("/topics/t2/topic-analysis/questions/q1");
  });
});
