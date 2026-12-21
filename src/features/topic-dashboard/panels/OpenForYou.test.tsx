import { papersQuery, screeningQuery } from "@/features/papers";
import { topicVotesQuery, propsQuery } from "@/hooks/useProps";
import { Prop_Type } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import OpenForYou from "./OpenForYou";

const state = vi.hoisted(() => ({ memberIds: ["7"], extraction: null as null | object }));

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
vi.mock("@/features/papers", async (importOriginal) => (await import("../queryFixtures")).paperNamesStub(await importOriginal<object>()));
vi.mock("@/hooks/useGetUserId", async () => {
  const { loaded } = await import("../queryFixtures");
  return { useSelf: () => loaded({ id: "7" }) };
});
vi.mock("@/features/members", async (importOriginal) => {
  const { loaded } = await import("../queryFixtures");
  return {
    ...(await importOriginal<object>()),
    AskToJoin: () => "Ask to join",
    useTopicMembers: () => loaded(state.memberIds.map((id) => ({ id }))),
  };
});
vi.mock("../data/reads", () => ({ useExtraction: () => state.extraction }));

const part = (state: object = {}) => ({ data: undefined, isPending: false, isError: false, refetch: async () => {}, ...state });
// A topic with no run: its review is settled with nothing to judge.
const settled = { run: null, review: part() };
const prop = (id: string, type: Prop_Type, description: string) => ({ id, authorId: "u1", recorded: "", content: { topicId: "t1", type, description } });

const render = (props: ReturnType<typeof prop>[], extraction: object = settled) => {
  const client = new QueryClient();
  client.setQueryData(propsQuery("t1").queryKey, props);
  client.setQueryData(papersQuery("t1").queryKey, []);
  client.setQueryData(screeningQuery("t1").queryKey, []);
  client.setQueryData(topicVotesQuery("t1", "7").queryKey, []);
  state.extraction = extraction;
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <OpenForYou topicId="t1" />
    </QueryClientProvider>
  );
};

describe("OpenForYou", () => {
  it("lists a count with its unit, its members one step away and the page it leads to", () => {
    const html = render([prop("s1", Prop_Type.Statement, "Rotations restore soil")]);
    expect(html).toMatch(/<summary[^>]*>.*?1<\/span> statement without your vote/);
    expect(html).toContain("Rotations restore soil");
    expect(html).toContain('href="/topics/t1/topic-consensus-statements"');
    expect(html).toContain("Open Statements");
  });

  it("reads Nothing waits on you with nothing open, naming what arrives next", () => {
    const html = render([]);
    expect(html).toContain("Nothing waits on you.");
    expect(html).not.toContain("<summary");
  });

  it("is not caught up while the review items are read, and offers a retry when they fail", () => {
    expect(render([], { run: undefined, review: part({ isPending: true }) })).not.toContain("Nothing waits on you.");
    const failed = render([prop("s1", Prop_Type.Statement, "a")], { run: { id: "r1" }, review: part({ isError: true }) });
    expect(failed).toContain("Could not load the review items no member has judged.");
    expect(failed).toContain("Try again");
    expect(failed).toContain("statement without your vote");
  });

  it("offers a non-member the way to ask to join, in place of a list", () => {
    state.memberIds = ["8"];
    const html = render([prop("s1", Prop_Type.Statement, "a")]);
    state.memberIds = ["7"];
    expect(html).toContain("Ask to join");
    expect(html).not.toContain("<summary");
  });
});
