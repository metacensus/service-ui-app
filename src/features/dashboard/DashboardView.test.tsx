import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DashboardView, type DashboardState } from "@/features/dashboard/DashboardView";
import { formatDate } from "@/lib/date";
import type { TopicOpen } from "@/features/dashboard/model";

vi.mock("@/features/papers", async (importOriginal) => (await import("@/features/topic-dashboard/queryFixtures")).paperNamesStub(await importOriginal<object>()));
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
    expect(markup).toContain("underline-offset-2");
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
  });

  it("draws no section for a topic with nothing open", () => {
    const markup = render(ready({ open: [open({ lines: [statementsLine] }), open({ topic: { id: "t2", name: "Diet" } })] }));
    expect(markup.match(/<h3/g)).toHaveLength(1);
  });

  it("says Nothing waits on you with a way on, once every read has arrived", () => {
    const markup = render(ready());
    expect(markup).toContain("Nothing waits on you.");
    expect(markup).toContain("Review items are counted on each topic&#x27;s dashboard.");
    expect(markup).toContain('href="/topics"');
    expect(markup).toContain("Your topics");
  });

  it("holds the empty state back while a read is arriving", () => {
    const markup = render(ready({ open: [open({ arriving: true })] }));
    expect(markup).not.toContain("Nothing waits on you.");
    expect(markup).toContain("Loading what is open for you");
  });

  it("keeps a topic's other lines and says which it could not load, with Try again", () => {
    const markup = render(ready({ open: [open({ lines: [statementsLine], lost: [{ key: "unscreened", reads: ["papers"] }] })] }));
    expect(markup).toContain("First text");
    expect(markup).toContain("Could not load the papers with no screening proposed.");
    expect(markup).toContain("Try again");
  });

  it("says an outage once, not per topic", () => {
    const lost = [{ key: "unscreened" as const, reads: ["papers" as const] }];
    const markup = render(
      ready({ open: [open({ lost }), open({ topic: { id: "t2", name: "Diet" }, lost })] }),
    );
    expect(markup.match(/Could not load what is open for you\./g)).toHaveLength(1);
    expect(markup).not.toContain("Could not load the papers");
  });

  it("with no topics, says so and offers Topics as a link and Create topic as a button, drawing neither card", () => {
    const markup = render({ kind: "ready", name: "Ada", rows: [], open: [], retryOpen: vi.fn(), recent: [] });
    expect(markup).toContain("You are in no topic yet.");
    expect(markup).toContain("Join a topic to vote");
    expect(markup).toContain('href="/topics"');
    expect(markup).toContain("Create topic");
    expect(markup).not.toContain("Open for you");
    expect(markup).not.toContain("Your topics");
  });
});
