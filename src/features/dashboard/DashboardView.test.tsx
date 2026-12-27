import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DashboardView, type DashboardState } from "@/features/dashboard/DashboardView";
import { formatDate } from "@/lib/date";
import type { TopicOpen, TopicRef } from "@/features/dashboard/model";

// No `importOriginal`: the papers barrel is in an import cycle with the moved `OpenLine` (#962).
vi.mock("@/features/papers", async () => (await import("@/features/topic-dashboard/queryFixtures")).paperNamesStub({}));
vi.mock("@/features/topics/components/CreateTopicDialog", () => ({ CreateTopicDialog: () => null }));

const link = (to: string) => ({ href: to, linkProps: {} });
const render = (state: DashboardState) =>
  renderToStaticMarkup(<DashboardView state={state} link={link} onRetry={vi.fn()} />);

const sleep = { id: "topic:1", name: "Sleep" };
const open = (state: Partial<TopicOpen> = {}): TopicOpen => ({
  topic: sleep,
  lines: [],
  lost: [],
  arriving: false,
  retry: vi.fn(),
  ...state,
});
const statementsLine = {
  key: "statements" as const,
  count: 2,
  unit: "statements without your vote",
  page: "Statements",
  to: "/topics/topic:1/topic-consensus-statements",
  entries: [
    { key: "s1", label: "First text", to: "/topics/topic:1/topic-consensus-statements" },
    { key: "s2", label: "Second text", to: "/topics/topic:1/topic-consensus-statements" },
  ],
};
const screeningLine = {
  key: "screening" as const,
  count: 1,
  unit: "screening proposal without your vote",
  page: "Papers",
  to: "/topics/topic:1/topic-papers",
  entries: [{ key: "x", label: "Include:", paperId: "p1", to: "/topics/topic:1/topic-papers/p1" }],
};
const ready = (rest: Partial<Extract<DashboardState, { kind: "ready" }>> = {}): DashboardState => ({
  kind: "ready",
  name: "Ada",
  rows: [{ ...sleep, joined: "2026-03-04T10:00:00Z" }],
  open: [open()],
  retryOpen: vi.fn(),
  recent: [sleep],
  ...rest,
});

describe("Dashboard", () => {
  it("loads", () => {
    expect(render({ kind: "loading" })).toContain("Loading your dashboard");
  });

  it("offers a retry when a read fails", () => {
    const markup = render({ kind: "error" });
    expect(markup).toContain("did not load");
    expect(markup).toContain("Try again");
  });

  it("greets the member and lists the topics with their link and join date, without a vote count", () => {
    const markup = render(ready());
    expect(markup).toContain("Hello, Ada");
    expect(markup).toContain('href="/topics/topic:1/topic-dashboard"');
    expect(markup).toContain(formatDate("2026-03-04T10:00:00Z"));
    expect(markup).not.toContain("Awaiting your vote");
    expect(markup).toContain("Recently viewed");
  });

  it("heads each topic's section with its name and draws its lines, each count opening its entries", () => {
    const markup = render(ready({ open: [open({ lines: [statementsLine, screeningLine] })] }));
    expect(markup).toContain("Open for you");
    expect(markup).toMatch(/<h3[^>]*>.*?href="\/topics\/topic:1\/topic-dashboard"/);
    expect(markup).toMatch(/<summary[^>]*>.*?2<\/span> statements without your vote/);
    expect(markup).toContain("First text");
    expect(markup).toContain('href="/topics/topic:1/topic-papers/p1"');
    expect(markup).toContain("Open Statements");
    expect(markup).toContain('href="/topics/topic:1/topic-papers"');
    expect(markup).not.toContain("Nothing waits on you.");
    const counts = markup.match(/<span class="[^"]*tabular-nums[^"]*">/g) ?? [];
    const inSummary = markup.match(/<summary[^>]*><span class="[^"]*tabular-nums/g) ?? [];
    expect(counts).toHaveLength(2);
    expect(inSummary).toHaveLength(2);
  });

  it("draws no section for a topic with nothing open", () => {
    const markup = render(ready({ open: [open({ lines: [statementsLine] }), open({ topic: { id: "t2", name: "Diet" } })] }));
    expect(markup.match(/<h3/g)).toHaveLength(1);
  });

  it("holds the empty state back while a read is arriving", () => {
    const markup = render(ready({ open: [open({ arriving: true })] }));
    expect(markup).not.toContain("Nothing waits on you.");
    expect(markup).toContain("Loading what is open for you");
  });

  it("keeps a topic's other lines and says which it could not load, with Try again", () => {
    const markup = render(ready({ open: [open({ lines: [statementsLine], lost: ["unscreened", "screening"] })] }));
    expect(markup).toContain("First text");
    expect(markup).toContain("Could not load the papers with no screening proposed and the screening proposals without your vote.");
    expect(markup).toContain("Try again");
  });

  it("says an outage once when every topic lost every line, and a partial loss keeps its section", () => {
    const all = (topic: TopicRef): TopicOpen => open({ topic, lost: ["unscreened", "screening", "statements", "members"] });
    const diet = { id: "t2", name: "Diet" };
    const outage = render(ready({ open: [all(sleep), all(diet)] }));
    expect(outage.match(/Could not load what is open for you\./g)).toHaveLength(1);
    expect(outage).not.toContain("Could not load the");

    const partial = render(ready({ open: [open({ lost: ["unscreened", "screening"] })] }));
    expect(partial).not.toContain("Could not load what is open for you.");
    expect(partial).toContain("Could not load the papers with no screening proposed");
  });
});
