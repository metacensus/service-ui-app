import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TopicHeader from "./TopicHeader";

vi.mock("@/hooks/useTopics", () => ({
  useTopicSigned: () => ({
    data: { id: "t1", authorId: "u1", content: { name: "Sleep", description: "How sleep shapes memory." } },
  }),
}));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }),
}));

describe("TopicHeader", () => {
  it("names the topic as an h2, links back to Topics and gives its description", () => {
    const html = renderToStaticMarkup(<TopicHeader topicId="t1" />);

    expect(html).toMatch(/<h2[^>]*>Sleep<\/h2>/);
    expect(html).toContain('href="/topics"');
    expect(html).toContain("How sleep shapes memory.");
  });
});
