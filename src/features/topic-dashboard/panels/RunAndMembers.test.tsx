import { runSelection } from "@/features/extraction";
import { papersQuery, type PaperRow } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/queries";
import { Prop_Type, Vote_Position, type PropSigned, type Run, type VoteSigned } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failed, loaded, pending } from "../queryFixtures";
import RunAndMembers from "./RunAndMembers";

const reads = vi.hoisted(() => ({ members: undefined as unknown, extraction: undefined as unknown }));

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
vi.mock("@/hooks/useGetUserId", async () => {
  const { loaded } = await import("../queryFixtures");
  return { useSelf: () => loaded({ id: "ada" }) };
});
vi.mock("@/features/members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTopicMembers: () => reads.members,
  useUsers: () => ({ data: [{ id: "hopeful", name: "Hope Ful" }] }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/topics/t1", searchStr: "?run=gone" }),
}));
vi.mock("../data/reads", () => ({ useExtraction: () => reads.extraction }));
vi.mock("@/features/extraction/useExtractionTab", () => ({ useExtractionTab: () => "data" }));

const progress = { overall: { judged: 3, total: 12 }, papers: [], runWide: { judged: 0, total: 0 } };
const part = (data: unknown, state: object = {}) => ({ data, isPending: false, isFetching: false, isError: false, refetch: async () => {}, ...state });
const extraction = (state: object = {}) => ({
  run: null,
  read: part(undefined),
  rows: part(1234),
  review: part(progress),
  ...state,
});
const run = (id: string, name: string, recorded: string) =>
  ({
    id,
    name,
    recorded,
    seal: {},
    topicId: "t1",
    engine: { name: "any-engine", version: "9.1" },
    papers: [...Array(5).fill("Extracted"), ...Array(2).fill("Failed")].map((outcome, i) => ({ paperId: `p${i}`, outcome })),
  }) as unknown as Run;
const member = (id: string, name: string, joined: string) => ({ id, joined, user: { id, name } });

const render = ({ runs = undefined as Run[] | undefined, members = [] as ReturnType<typeof member>[], papers = [] as PaperRow[], props = [] as PropSigned[], votes = [] as VoteSigned[] } = {}) => {
  const client = new QueryClient();
  reads.extraction = { ...(reads.extraction as object), ...(runs && { run: runSelection(runs).run }) };
  client.setQueryData(papersQuery("t1").queryKey, papers);
  client.setQueryData(propsQuery("t1").queryKey, props);
  client.setQueryData(topicVotesQuery("t1").queryKey, votes);
  reads.members = { ...loaded(members), members };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <RunAndMembers topicId="t1" />
    </QueryClientProvider>
  );
};

beforeEach(() => {
  reads.extraction = extraction();
  reads.members = undefined;
});

// The same shape of topic in two unrelated fields: only the text the API carries differs.
describe.each([
  { field: "a shoreline survey", text: "Tide pools hold more species at the low mark.", runName: "tidepool-pass-3", people: ["Ada Shore", "Ben Reef"] },
  { field: "a cathedral restoration", text: "Lime mortar outlasts cement on old stone.", runName: "mortar-pass-3", people: ["Ada Mason", "Ben Vault"] },
])("the run and members panel for $field", ({ text, runName, people: [ada, ben] }) => {
  const runs = [run("r1", "older-pass", "2026-01-01T00:00:00Z"), run("r2", runName, "2026-02-03T00:00:00Z")];
  const members = [member("ada", ada!, "2025-12-01T00:00:00Z"), member("ben", ben!, "2025-11-01T00:00:00Z")];
  const props = [
    { id: "s1", authorId: "ben", recorded: "2026-01-10T00:00:00Z", content: { topicId: "t1", type: Prop_Type.Statement, description: text } },
    { id: "a1", authorId: "ada", recorded: "2026-01-12T00:00:00Z", content: { topicId: "t1", type: Prop_Type.UserAdmit, description: "asks to join", target: { userId: "hopeful" } } },
  ];
  const votes = [
    { recorded: "2026-01-15T00:00:00Z", content: { topicId: "t1", propId: "a1", userId: "ada", position: Vote_Position.For, explanation: "", citations: [] } },
  ];

  it("names the newest run with its date, engine, counts and review progress, linking to Extraction and the Workbench", () => {
    const html = render({ runs, members, props, votes });
    expect(html).toContain(runName);
    expect(html).not.toContain("older-pass");
    expect(html).toContain("3 Feb 2026 · any-engine 9.1");
    expect(html).toMatch(/Result rows<\/dt><dd[^>]*><a[^>]*>1,234</);
    expect(html).toContain("3 of 12 review items judged");
    expect(html).toContain('href="/topics/t1/topic-review/data"');
    expect(html).toContain('href="/topics/t1/topic-review"');
    expect(html).toContain('href="/topics/t1/topic-workbench"');
  });

  it("lists each member with when they joined and last acted, the reader marked, and who asks to join", () => {
    const html = render({ runs, members, props, votes });
    expect(html).toMatch(/<a[^>]*href="\/topics\/t1\/topic-members"[^>]*>All 2 members</);
    expect(html.indexOf(ada!)).toBeLessThan(html.indexOf(ben!));
    expect(html).toContain("joined 1 Dec 2025 · last acted 15 Jan 2026");
    expect(html).toContain("joined 1 Nov 2025 · last acted 10 Jan 2026");
    expect(html).toMatch(new RegExp(`${ada}[^<]*</a><span[^>]*>You<`));
    expect(html).not.toMatch(new RegExp(`${ben}[^<]*</a><span[^>]*>You<`));
    expect(html).toContain("1 asking to join");
    expect(html).toContain("Hope Ful");
    expect(html).toContain("1 member for");
    expect(html).toContain('href="/topics/t1/topic-members"');
  });

  it("says a member has no acts yet", () => {
    expect(render({ members })).toContain("no acts yet");
  });

  it("says there is no run yet, and still links to the Workbench", () => {
    const html = render({ members });
    expect(html).toContain("No run yet.");
    expect(html).toContain('href="/topics/t1/topic-workbench"');
  });

  it("says when a topic has no members and names the next step", () => {
    const html = render({ runs });
    expect(html).toContain("No one has joined yet.");
    expect(html).toContain("People ask to join from Topics or from this page.");
  });

  it("reads a topic that is only papers: no run and no members", () => {
    const html = render({ papers: [{ id: "p1", authorId: "ada", recorded: "2026-01-01T00:00:00Z" } as PaperRow] });
    expect(html).toContain("No run yet.");
    expect(html).toContain("No one has joined yet.");
  });
});

describe("the run and members panel's states", () => {
  const runs = [run("r1", "pass-1", "2026-01-01T00:00:00Z")];

  it("says the run is unknown when the URL names one the topic lacks, sealed runs or not", () => {
    reads.extraction = extraction({ run: null, why: "unknown" });
    const html = render({});
    expect(html).toContain("Unknown run.");
    expect(html).toContain("Show the newest sealed run");
    expect(html).toContain('href="/topics/t1"');
    expect(html).not.toContain("No sealed run yet.");
    expect(html).not.toContain("No run yet.");
  });

  it("says no sealed run yet when the topic has runs and none is sealed", () => {
    reads.extraction = extraction({ run: null, why: "unsealed" });
    const html = render({});
    expect(html).toContain("No sealed run yet.");
    expect(html).not.toContain("No run yet.");
  });

  it("says no review item is selected rather than drawing an empty meter", () => {
    reads.extraction = extraction({ review: part({ ...progress, overall: { judged: 0, total: 0 } }) });
    const html = render({ runs });
    expect(html).toContain("No review items are selected in this run.");
    expect(html).not.toContain('role="meter"');
  });

  it("loads the run while it is pending, and offers a retry when its read fails", () => {
    reads.extraction = extraction({ run: undefined, read: part(undefined, { isPending: true }) });
    expect(render({})).toContain("Loading the run");
    reads.extraction = extraction({ run: undefined, read: part(undefined, { isError: true }) });
    const html = render({});
    expect(html).toContain("Could not load the run.");
    expect(html).toContain("Try again");
  });

  it("draws the run and what its own reads gave when the result rows fail, and says so in their place", () => {
    reads.extraction = extraction({ rows: part(undefined, { isError: true }) });
    const html = render({ runs });
    expect(html).toContain("pass-1");
    expect(html).toContain("3 of 12 review items judged");
    expect(html).toContain("Could not load the rows.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Could not load the run.");
  });

  it("draws the run and its rows when the review fails, and offers a retry for the review", () => {
    reads.extraction = extraction({ review: part(undefined, { isError: true }) });
    const html = render({ runs });
    expect(html).toContain("Result rows");
    expect(html).toContain("1,234");
    expect(html).toContain("Could not load how far the review has come.");
    expect(html).toContain("Try again");
  });

  it("lists the members by when they joined and notes that last acts and asks are on their way", () => {
    const client = new QueryClient();
    client.setQueryData(papersQuery("t1").queryKey, [{ id: "p1", authorId: "ben", recorded: "2026-03-01T00:00:00Z" } as PaperRow]);
    const people = [member("ada", "Ada Late", "2025-12-01T00:00:00Z"), member("ben", "Ben Early", "2025-11-01T00:00:00Z")];
    reads.members = { ...loaded(people), members: people };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <RunAndMembers topicId="t1" />
      </QueryClientProvider>
    );
    expect(html.indexOf("Ben Early")).toBeLessThan(html.indexOf("Ada Late"));
    expect(html).not.toMatch(/last acted \d/);
    expect(html).toContain("Loading when members last acted");
    expect(html).toContain("Loading who is asking to join");
  });

  it("loads the members while the member list is pending", () => {
    const client = new QueryClient();
    reads.members = { ...pending(), members: undefined };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <RunAndMembers topicId="t1" />
      </QueryClientProvider>
    );
    expect(html).toContain("Loading the members");
  });

  it("offers a retry when the member list fails", () => {
    const client = new QueryClient();
    reads.members = { ...failed(), members: undefined };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <RunAndMembers topicId="t1" />
      </QueryClientProvider>
    );
    expect(html).toContain("Could not load the members.");
    expect(html).toContain("Try again");
  });
});
