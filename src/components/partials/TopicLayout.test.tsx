import type { ReactNode } from "react";
import { usePaperName } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@metacensus/library-api";
import { papersQuery, type PaperRow } from "@/features/papers";
import TopicLayout from "./TopicLayout";

const state = vi.hoisted(() => ({ data: undefined as unknown, error: undefined as unknown }));

vi.mock("@/hooks/useTopics", () => ({
  useTopic: () => ({ data: state.data, error: state.error }),
}));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }),
}));
vi.mock("./TopicHeader", () => ({ default: () => <header>header</header> }));
vi.mock("@/components/partials/topics/TopicFlowNav", () => ({ default: () => <nav>steps</nav> }));
vi.mock("@/features/members", () => ({ JoinBand: () => <aside>join band</aside> }));
vi.mock("@/app/(authenticated)/topics/[topicId]/PushRecentlyViewedTopic", () => ({
  PushRecentlyViewedTopic: () => <i>pushed</i>,
}));

const row = (id: string, recorded: string, family: string): PaperRow =>
  ({
    id,
    recorded,
    publicationId: `pub:${id}`,
    publication: {
      id: `pub:${id}`,
      title: "Dose",
      published: { year: "2023", month: "Mar", day: "4", season: "", medlineDate: "" },
      authors: [{ family, given: "A", literal: "" }],
      identifiers: [],
    },
  }) as unknown as PaperRow;

const papers = [row("papr:2", "2024-02-01", "Smith"), row("papr:1", "2024-01-01", "Smith")];

const Named = () => {
  const name = usePaperName();
  return (
    <ul>
      {papers.map((paper) => (
        <li key={paper.id}>{name(paper.publication)}</li>
      ))}
    </ul>
  );
};

const render = (child: ReactNode = <main>page</main>) => {
  const client = new QueryClient();
  client.setQueryData(papersQuery("topc:1").queryKey, papers);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <TopicLayout topicId="topc:1">{child}</TopicLayout>
    </QueryClientProvider>,
  );
};

describe("TopicLayout", () => {
  it("wraps the page with the header and step bar and records the visit", () => {
    state.data = { id: "topc:1" };
    state.error = undefined;
    const html = render();
    expect(html).toContain("header");
    expect(html).toContain("steps");
    expect(html).toContain("pushed");
    expect(html).toContain("page");
    expect(html).toContain("join band");
  });

  it("names the topic's papers for every page below it, in the order the topic added them", () => {
    state.data = { id: "topc:1" };
    state.error = undefined;
    const html = render(<Named />);
    expect(html).toMatch(/<li>2023b\sSmith<\/li><li>2023a\sSmith<\/li>/);
  });

  it("records no visit while the topic loads", () => {
    state.data = undefined;
    state.error = undefined;
    const html = render();
    expect(html).toContain("steps");
    expect(html).not.toContain("pushed");
  });

  it("answers an unknown topic with a message and a link back, and records nothing", () => {
    state.data = undefined;
    state.error = new ApiError("GET", "/topic/topc%3Anope", 404, "");
    const html = render();
    expect(html).toMatch(/<span role="heading" aria-level="1">Topic not found<\/span>/);
    expect(html).toContain("This topic doesn&#x27;t exist, or was removed.");
    expect(html).toContain('href="/topics"');
    expect(html).not.toContain("header");
    expect(html).not.toContain("steps");
    expect(html).not.toContain("join band");
    expect(html).not.toContain("pushed");
    expect(html).not.toContain("page");
  });
});
