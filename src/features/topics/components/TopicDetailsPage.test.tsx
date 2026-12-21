import { Prop_Type, type PropSigned, type TopicSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { questionOf } from "@/features/topic-dashboard";
import { TopicDetails } from "./TopicDetailsPage";

const prop = (id: string, type: Prop_Type, description: string, recorded?: string): PropSigned => ({
  id,
  authorId: "u1",
  recorded,
  content: { topicId: "topic:1", type, description },
});

vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

describe("TopicDetails", () => {
  const topic: TopicSigned = { id: "topic:1", authorId: "u1", content: { name: "Statins", description: "Do statins help?" } };

  it("lists the question with the topic's fields", () => {
    const html = renderToStaticMarkup(
      <TopicDetails
        topic={topic}
        question={questionOf([prop("p1", Prop_Type.TopicQuestion, "Do statins cut cardiac events?")]) ?? undefined}
        memberCount={2}
      />
    );
    expect(html).toContain("Question");
    expect(html).toContain("Do statins cut cardiac events?");
  });

  it("shows the same question as the dashboard when a topic holds two", () => {
    const props = [
      prop("p1", Prop_Type.TopicQuestion, "Old question", "2026-01-01T00:00:00Z"),
      prop("p2", Prop_Type.TopicQuestion, "New question", "2026-02-01T00:00:00Z"),
    ];
    const html = renderToStaticMarkup(<TopicDetails topic={topic} question={questionOf(props) ?? undefined} memberCount={2} />);
    expect(html).toContain("New question");
    expect(html).not.toContain("Old question");
  });

  it("shows no question when the topic has none", () => {
    expect(renderToStaticMarkup(<TopicDetails topic={topic} memberCount={2} />)).not.toContain(
      "Question"
    );
  });

  it("shows the member count as a link to the Contributors tab", () => {
    const html = renderToStaticMarkup(<TopicDetails topic={topic} memberCount={2} />);
    expect(html).toContain('href="/topics/topic:1/topic-contributors"');
    expect(html).toContain("2, see Contributors");
  });

  it("says when the members could not be loaded", () => {
    expect(renderToStaticMarkup(<TopicDetails topic={topic} membersFailed />)).toContain(
      "couldn&#x27;t load the members."
    );
  });
});
