import { formatDate } from "@/lib/date";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ params, children }: { params: { topicId: string }; children: ReactNode }) => (
    <a href={`/topics/${params.topicId}/topic-dashboard`}>{children}</a>
  ),
}));

vi.mock("@/features/members", () => ({
  AskToJoin: ({ topicId }: { topicId: string }) => <span>Ask to join {topicId}</span>,
}));

import { TopicList } from "./TopicList";

const list = (props: Partial<Parameters<typeof TopicList>[0]>) =>
  renderToStaticMarkup(
    <TopicList
      topics={[]}
      memberCounts={{}}
      loading={false}
      filter=""
      onFilterChange={() => {}}
      onCreate={() => {}}
      {...props}
    />
  );

describe("TopicList", () => {
  it("names its search by its label", () => {
    const html = list({});
    expect(html).toMatch(/<label [^>]*for="([^"]+)"[^>]*>Search topics<\/label>/);
    expect(html).toMatch(/<input [^>]*type="search" id="/);
    expect(html).not.toContain("Search topics.");
  });

  it("rows each topic with its link, description, created date and member count", () => {
    const html = list({
      topics: [
        { id: "topic:1", recorded: "2026-03-04T12:00:00Z", authorId: "u1", content: { name: "Statins", description: "Do statins help?" } },
        { id: "topic:2", authorId: "u1", content: { name: "Aspirin", description: "Does aspirin help?" } },
      ],
      memberCounts: { "topic:1": 3 },
    });

    expect(html).toContain('<a href="/topics/topic:1/topic-dashboard">Statins</a>');
    expect(html).toContain("Do statins help?");
    expect(html).toContain(formatDate("2026-03-04T12:00:00Z"));
    expect(html).toContain(">3<");
    expect(html).toContain('<a href="/topics/topic:2/topic-dashboard">Aspirin</a>');
    expect(html).toContain("Ask to join topic:1");
    expect(html).toContain("Ask to join topic:2");
    expect(html.match(/—/g)).toHaveLength(2);
  });

  it("filters the rows by its filter", () => {
    const html = list({
      topics: [
        { id: "topic:1", authorId: "u1", content: { name: "Statins", description: "Do statins help?" } },
        { id: "topic:2", authorId: "u1", content: { name: "Aspirin", description: "Does aspirin help?" } },
      ],
      filter: "aspirin",
    });

    expect(html).toContain("Aspirin");
    expect(html).not.toContain("Statins");
  });

  it("names a removed topic by neither a name nor a description, and marks it with nothing", () => {
    const html = list({
      topics: [{ id: "topic:1", authorId: "u1", removal: { userId: "u1", recorded: "2026-03-05T00:00:00Z" } }],
    });

    expect(html).toContain('<a href="/topics/topic:1/topic-dashboard"></a>');
    expect(html).not.toContain("Protected");
  });

  it("says there are no topics yet", () => {
    expect(list({})).toContain("No topics yet");
  });

  it("offers Create topic when there are no topics", () => {
    expect(list({})).toMatch(/<button[^>]*>.*Create topic<\/button>/);
  });
});
