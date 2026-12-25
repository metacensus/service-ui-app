import { evidenceQuestionsQuery } from "@/features/analysis";
import { runsQuery } from "@/features/extraction";
import { papersQuery, screeningQuery } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { Prop_Type, Vote_Position } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TopicDashboard from "./TopicDashboard";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/", searchStr: "" }),
}));
vi.mock("@/lib/routerLink", async () => (await import("./queryFixtures")).routerLinkStub());
vi.mock("@/hooks/useGetUserId", async () => {
  const { loaded } = await import("./queryFixtures");
  return { useSelf: () => loaded({ id: "7" }) };
});
vi.mock("@/hooks/useTopics", async () => {
  const { loaded } = await import("./queryFixtures");
  return { useTopic: () => loaded({ id: "t1", name: "Creatine" }) };
});
vi.mock("@/features/members", async (importOriginal) => {
  const { loaded } = await import("./queryFixtures");
  const member = { id: "7", joined: "2025-12-01T00:00:00Z", user: { name: "Sophia Taylor" } };
  return {
    ...(await importOriginal<typeof import("@/features/members")>()),
    useTopicMembers: () => ({ ...loaded([member]), members: [member] }),
  };
});
vi.mock("@/hooks/useProps", async (importOriginal) => {
  const { loaded } = await import("./queryFixtures");
  const prop = (id: string, type: Prop_Type) => ({ id, recorded: "", content: { topicId: "t1", type, description: `${id} text` } });
  return {
    ...(await importOriginal<typeof import("@/hooks/useProps")>()),
    useProps: () => loaded([prop("q", Prop_Type.TopicQuestion), prop("s1", Prop_Type.Statement)]),
    useVotes: () => loaded([{ content: { position: "For" } }]),
  };
});
vi.mock("@/features/protocol", async (importOriginal) => {
  const { loaded } = await import("./queryFixtures");
  return { ...(await importOriginal<object>()), useProtocol: () => loaded({ id: "prtc:1", topicId: "t1", sections: [{ sectionId: "psec:1", title: "PICO", elements: [] }] }) };
});
vi.mock("./data/reads", async () => {
  const { loaded } = await import("./queryFixtures");
  return {
    // A run with one extracted paper, three of its four selected items unjudged.
    useExtraction: () => {
      const part = (data: unknown) => ({ data, isPending: false, isError: false, refetch: async () => {} });
      return {
        run: { id: "r1", name: "first pass", recorded: "", papers: [{ paperId: "p2", outcome: "Extracted" }] },
        read: part(undefined),
        rows: part(0),
        review: part({ overall: { judged: 1, total: 4 }, papers: [{ paperId: "p2", overall: { judged: 1, total: 4 } }], runWide: { judged: 0, total: 0 } }),
      };
    },
  };
});

describe("TopicDashboard", () => {
  const queryClient = new QueryClient();
  const paper = (id: string, title: string) => ({
    id,
    topicId: "t1",
    publicationId: `pub-${id}`,
    authorId: "u1",
    recorded: "",
    publication: { id: `pub-${id}`, identifiers: [], title, journal: "", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [] },
  });
  const screen = (id: string, paperId: string) =>
    ({ id, authorId: "u1", recorded: "", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "", subject: { paperId } } });
  queryClient.setQueryData(papersQuery("t1").queryKey, [
    paper("p1", "A trial of creatine"),
    paper("p2", "A cohort of sleepers"),
    paper("p3", "A review of doses"),
  ]);
  queryClient.setQueryData(screeningQuery("t1").queryKey, [screen("ta1", "p1"), screen("ta3", "p3")]);
  queryClient.setQueryData(topicVotesQuery("t1", "7").queryKey, [
    { content: { topicId: "t1", propId: "ta3", userId: "7", position: Vote_Position.For, explanation: "", citations: [] } },
  ]);
  queryClient.setQueryData(propsQuery("t1").queryKey, [
    { id: "q", authorId: "u1", recorded: "2026-01-02T00:00:00Z", content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: "q text" } },
    { id: "s1", authorId: "u1", recorded: "2026-01-03T00:00:00Z", content: { topicId: "t1", type: Prop_Type.Statement, description: "s1 text" } },
  ]);
  queryClient.setQueryData(topicVotesQuery("t1").queryKey, []);
  queryClient.setQueryData(runsQuery("t1").queryKey, []);
  queryClient.setQueryData(evidenceQuestionsQuery("t1").queryKey, []);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <TopicDashboard topicId="t1" />
    </QueryClientProvider>
  );

  it("opens on the band and the count row, above the panels", () => {
    expect(html).toContain("Since you joined · 1 Dec");
    expect(html.indexOf("Since you joined")).toBeLessThan(html.indexOf("Open for you"));
    expect(html.indexOf("The topic&#x27;s pages")).toBeLessThan(html.indexOf("Open for you"));
    expect(html).toMatch(/href="\/topics\/t1\/topic-papers"[^>]*>.*?3.*?papers/);
    expect(html).toMatch(/href="\/topics\/t1\/topic-workbench"/);
    expect(html).toContain("1 with no majority yet");
    expect(html).toContain("1 statement proposed");
  });

  it("puts what is open for the reader first among the panels", () => {
    expect(html.indexOf("Open for you")).toBeGreaterThan(-1);
    expect(html.indexOf("Open for you")).toBeLessThan(html.indexOf("Scientific question"));
  });

  it("shows every card", () => {
    for (const title of ["Protocol", "Papers", "Consensus statements", "Run", "Members"])
      expect(html).toContain(title);
    expect(html).toContain("Sophia Taylor");
  });

  it("reads the papers and their screening into what is open and the pipeline, a vote moving no paper on", () => {
    expect(html).toMatch(/Title and abstract: .*n\.d\.\sA trial of/);
    expect(html.slice(html.indexOf("Open for you"), html.indexOf("Scientific question"))).not.toContain("A review of");
    expect(html).toContain('aria-label="In the topic: 3 papers, in the topic"');
    expect(html).toContain('aria-label="Title and abstract: 2 papers, no majority yet"');
    expect(html).not.toContain("Full text: ");
  });

  it("asks for review of the selected run's unjudged items, leading to the review workspace", () => {
    expect(html).toMatch(/3<\/span> review items no member has judged/);
    expect(html).toMatch(/3 of 4 unjudged in .*n\.d\.\sA cohort of/);
    expect(html).toContain('href="/topics/t1/topic-review"');
  });

  it("shows no scope and no vote outcome", () => {
    expect(html).not.toMatch(/Investigational approach|Systematic review|Meta-analysis|Targeted guideline revision/);
    // The run panel's "Papers failed" counts extractions, not a vote.
    expect(html).not.toMatch(/passed|(?<!Papers )failed|locked/i);
  });
});
