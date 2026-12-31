import { Identifier_Scheme, Prop_Type, type PropSigned, type Publication, Vote_Position } from "@metacensus/library-api";
import { PaperNames, ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listPapers, looked } = vi.hoisted(() => ({
  listPapers: vi.fn(),
  looked: { publication: undefined as Publication | undefined },
}));
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: { listPapers } } }));
vi.mock("@/hooks/useTopics", () => ({ useTopic: () => ({ data: { name: "Sleep" } }) }));
vi.mock("../import", () => ({ ImportPapers: () => <p>The PubMed search</p> }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string, search?: Record<string, string>) => ({
    href: search ? `${to}?${new URLSearchParams(search)}` : to,
    linkProps: {},
  }),
}));
// A server render runs no submit, so a lookup's answer is set on the mutation's result.
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useMutation: ((options) => {
      const result = actual.useMutation(options);
      return looked.publication ? { ...result, data: looked.publication } : result;
    }) as typeof actual.useMutation,
  };
});

import { memberListQuery } from "@/features/members/queries";
import { propsQuery, selfQuery, topicVotesQuery } from "@/hooks/queries";
import { papersQuery, paperScreeningQuery, screeningQuery } from "../data/queries";
import { publicationsOf } from "../model/names";
import { AddPaperForm } from "./AddPaper";
import { Papers } from "./Papers";
import { Screening } from "./Screening";

const publication = (id: string, title: string, family = "Smith"): Publication => ({
  id,
  identifiers: [
    { scheme: Identifier_Scheme.Doi, value: `10.1/${id}` },
    { scheme: Identifier_Scheme.Pmid, value: "12345678" },
  ],
  title,
  journal: "J Sleep",
  published: { year: "2021", month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: "What the trial found.",
  authors: [{ family, given: "Jane", literal: "", orcid: "" }],
});

/** The caller, u1, signed in, and a member of t1 or not. */
const signedIn = (queryClient: QueryClient, member: boolean) => {
  queryClient.setQueryData(selfQuery.queryKey, { id: "u1" } as never);
  queryClient.setQueryData(memberListQuery("t1").queryKey, [{ id: member ? "u1" : "u2" }]);
};

const render = (queryClient: QueryClient, node: ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <PaperNames papers={publicationsOf(queryClient.getQueryData(papersQuery("t1").queryKey) ?? [])}>
        <ToastProvider>{node}</ToastProvider>
      </PaperNames>
    </QueryClientProvider>
  );

describe("the papers list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    looked.publication = undefined;
  });

  it("reads each paper's publication from the paper, and leaves out a paper that names none", async () => {
    listPapers.mockResolvedValue([
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") },
      { id: "p2", topicId: "t1", publicationId: "b2", authorId: "u1", recorded: "2026-03-01T00:00:00Z" },
    ]);

    const rows = await papersQuery("t1").queryFn!({} as never);

    expect(rows.map((row) => row.publication.title)).toEqual(["Cannabis and sleep"]);
  });

  it("shows each paper's name and that no screening is proposed on it, and its title, journal, date and identifiers only from the column menu", () => {
    const queryClient = new QueryClient();
    signedIn(queryClient, false);
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", recorded: "2026-03-01T00:00:00Z", publication: publication("b1", "Cannabis and sleep") },
    ]);
    queryClient.setQueryData(screeningQuery("t1").queryKey, []);

    const markup = render(queryClient, <Papers topicId="t1" />);

    expect(markup).toContain("2021\u00a0Smith");
    expect(markup).toContain("Search papers.");
    expect(markup).toContain("Not proposed");
    const headers = [...markup.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);
    expect(headers).toEqual(["Paper", "Screening", "Added"]);
    expect(markup).not.toContain("Cannabis and sleep");
    expect(markup).not.toContain("J Sleep");
  });

  it("shows each paper's latest stage with its majority and counts, and not proposed where none is", () => {
    const queryClient = new QueryClient();
    signedIn(queryClient, false);
    queryClient.setQueryData(memberListQuery("t1").queryKey, [{ id: "u1" }, { id: "u2" }, { id: "u3" }]);
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Voted on", "Voted") },
      { id: "p2", topicId: "t1", publicationId: "b2", authorId: "u1", publication: publication("b2", "Proposed", "Proposed") },
      { id: "p3", topicId: "t1", publicationId: "b3", authorId: "u1", publication: publication("b3", "Not proposed", "Idle") },
      { id: "p4", topicId: "t1", publicationId: "b4", authorId: "u1", publication: publication("b4", "Against", "Against") },
    ]);
    const proposal = (id: string, type: Prop_Type, paperId: string, recorded: string) =>
      ({ id, authorId: "u1", recorded, content: { topicId: "t1", type, description: "", subject: { paperId } } });
    queryClient.setQueryData(screeningQuery("t1").queryKey, [
      proposal("s1", Prop_Type.PaperScreen, "p1", "2026-03-01T00:00:00Z"),
      proposal("e1", Prop_Type.PaperEligible, "p1", "2026-03-02T00:00:00Z"),
      proposal("s2", Prop_Type.PaperScreen, "p2", "2026-03-01T00:00:00Z"),
      proposal("s4", Prop_Type.PaperScreen, "p4", "2026-03-01T00:00:00Z"),
      proposal("e9", Prop_Type.PaperEligible, "p9", "2026-03-03T00:00:00Z"),
    ]);
    const vote = (propId: string, userId: string, position: Vote_Position) =>
      ({ content: { topicId: "t1", propId, userId, position, explanation: "", citations: [] } });
    queryClient.setQueryData(topicVotesQuery("t1").queryKey, [
      vote("e1", "u1", Vote_Position.For),
      vote("e1", "u2", Vote_Position.For),
      vote("e1", "u3", Vote_Position.Against),
      vote("s1", "u1", Vote_Position.For),
      vote("s2", "u1", Vote_Position.For),
      vote("s2", "u2", Vote_Position.Against),
      vote("s4", "u1", Vote_Position.Against),
      vote("s4", "u2", Vote_Position.Against),
    ]);

    const markup = render(queryClient, <Papers topicId="t1" />);
    const rows = markup.split("<tbody")[1].split("<tr").slice(1);
    const row = (family: string) => rows.find((tr) => tr.includes(`2021\u00a0${family}`));

    expect(row("Voted")).toContain(">Full text: passing (2–1)<");
    expect(row("Proposed")).toContain(">Title and abstract: open (1–1)<");
    expect(row("Against")).toContain(">Title and abstract: failing (0–2)<");
    expect(row("Idle")).toContain(">Not proposed<");
    expect(markup).not.toContain("passed");
  });

  it.each([
    ["a member", true],
    ["a non-member", false],
  ])("offers Add by DOI or PMID and the Search PubMed view to %s alone, and Screen to both", (_, member) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") },
    ]);
    signedIn(queryClient, member);

    const markup = render(queryClient, <Papers topicId="t1" />);

    for (const control of [">Add by DOI or PMID<", "Search PubMed"]) expect(markup.includes(control)).toBe(member);
    expect(markup).toContain('aria-label="Screen 2021\u00a0Smith');
    expect(markup).not.toContain("Import from PubMed");
  });

  it("draws each row's Screening cell as a button named for the paper, and no Screen column or link", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") },
    ]);
    queryClient.setQueryData(screeningQuery("t1").queryKey, []);
    signedIn(queryClient, true);

    const markup = render(queryClient, <Papers topicId="t1" />);

    expect(markup).toMatch(/<button [^>]*aria-label="Screen 2021\u00a0Smith: Not proposed"[^>]*>Not proposed<\/button>/);
    expect(markup).not.toMatch(/<a [^>]*aria-label="Screen/);
    expect(markup).not.toContain(">Screen</th>");
    expect(markup).not.toContain("Screen</a>");
  });

  describe("papers waiting on the member", () => {
    const seed = (member: boolean, voted: string[]) => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(papersQuery("t1").queryKey, [
        { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", recorded: "2026-03-01T00:00:00Z", publication: publication("b1", "One", "Alpha") },
        { id: "p2", topicId: "t1", publicationId: "b2", authorId: "u1", recorded: "2026-03-02T00:00:00Z", publication: publication("b2", "Two", "Beta") },
        { id: "p3", topicId: "t1", publicationId: "b3", authorId: "u1", recorded: "2026-03-03T00:00:00Z", publication: publication("b3", "Three", "Gamma") },
      ]);
      const proposal = (id: string, paperId: string) =>
        ({ id, authorId: "u2", recorded: "2026-03-01T00:00:00Z", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "", subject: { paperId } } });
      queryClient.setQueryData(screeningQuery("t1").queryKey, [proposal("s1", "p1"), proposal("s2", "p2")]);
      queryClient.setQueryData(
        topicVotesQuery("t1").queryKey,
        voted.map((propId) => ({ content: { topicId: "t1", propId, userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } }))
      );
      signedIn(queryClient, member);
      return queryClient;
    };

    it("offers the member one control with the count, which opens the first in the queue", () => {
      const markup = render(seed(true, []), <Papers topicId="t1" />);

      expect(markup).toMatch(/href="\/topics\/t1\/topic-papers\/p2\?screen=queue"[^>]*>Screen 2 papers waiting on you</);
    });

    it("counts one paper in the singular, and none when everything is voted on", () => {
      expect(render(seed(true, ["s2"]), <Papers topicId="t1" />)).toContain(">Screen 1 paper waiting on you<");
      expect(render(seed(true, ["s1", "s2"]), <Papers topicId="t1" />)).not.toContain("waiting on you");
    });

    it("offers a non-member nothing to screen", () => {
      expect(render(seed(false, []), <Papers topicId="t1" />)).not.toContain("waiting on you");
    });
  });

  it("says to a non-member when the topic has no papers, and who adds them", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, []);
    signedIn(queryClient, false);

    const markup = render(queryClient, <Papers topicId="t1" />);

    expect(markup).toContain("No papers yet");
    expect(markup).toContain("The topic&#x27;s members add its papers.");
    expect(markup).not.toContain("The PubMed search");
  });
});

describe("the two views", () => {
  const paperRows = ["b1", "b2"].map((id, n) => ({
    id: `p${n + 1}`,
    topicId: "t1",
    publicationId: id,
    authorId: "u1",
    publication: publication(id, `Work ${id}`, `Family${n + 1}`),
  }));
  const seed = ({ member = true, papers = paperRows, question }: { member?: boolean; papers?: typeof paperRows; question?: string } = {}) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, papers);
    if (question) {
      const prop: PropSigned = {
        id: "q1",
        recorded: "2026-03-01T00:00:00Z",
        content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: question },
      } as PropSigned;
      queryClient.setQueryData(propsQuery("t1").queryKey, [prop]);
    }
    signedIn(queryClient, member);
    return queryClient;
  };
  /** Each link of the views bar: whether it is the current one, its words and its address. */
  const views = (markup: string) => {
    const bar = markup.match(/<nav[^>]*aria-label="Papers views"[^>]*>[^]*?<\/nav>/)?.[0] ?? "";
    return [...bar.matchAll(/<a\b([^>]*)>([^]*?)<\/a>/g)].map(([, attributes, inner]) => ({
      current: attributes.includes('aria-current="page"'),
      text: inner.replace(/<[^>]*>/g, ""),
      href: attributes.match(/href="([^"]*)"/)?.[1],
    }));
  };

  it("opens a member on the papers when the topic has some, the tab reading its count", () => {
    const markup = render(seed(), <Papers topicId="t1" />);

    expect(views(markup)).toEqual([
      { current: true, text: "Papers · 2", href: "/topics/t1/topic-papers?view=papers" },
      { current: false, text: "Search PubMed", href: "/topics/t1/topic-papers?view=search" },
    ]);
    expect(markup).toContain("2021\u00a0Family1");
    expect(markup).not.toContain("The PubMed search");
  });

  it("opens a member on the search when the topic has no papers", () => {
    const markup = render(seed({ papers: [] }), <Papers topicId="t1" />);

    expect(views(markup).map(({ current, text }) => [current, text])).toEqual([
      [false, "Papers · 0"],
      [true, "Search PubMed"],
    ]);
    expect(markup).toContain("The PubMed search");
    expect(markup).not.toContain("No papers yet");
  });

  it("takes the address's view over the default, either way", () => {
    const search = render(seed(), <Papers topicId="t1" view="search" />);
    expect(views(search).find((link) => link.current)?.text).toBe("Search PubMed");
    expect(search).toContain("The PubMed search");
    expect(search).not.toContain("2021\u00a0Family1");

    const papers = render(seed({ papers: [] }), <Papers topicId="t1" view="papers" />);
    expect(views(papers).find((link) => link.current)?.text).toBe("Papers · 0");
    expect(papers).toContain("No papers yet");
    expect(papers).not.toContain("The PubMed search");
  });

  it("offers Add by DOI or PMID beside the views on both", () => {
    for (const view of ["papers", "search"] as const)
      expect(render(seed(), <Papers topicId="t1" view={view} />)).toContain(">Add by DOI or PMID<");
  });

  it("puts the topic's question on one line above the search, and omits the line with no question", () => {
    const asked = render(seed({ question: "Does sleep help memory?" }), <Papers topicId="t1" view="search" />);
    expect(asked).toMatch(/<p [^>]*>Question: Does sleep help memory\?<\/p><p>The PubMed search<\/p>/);
    expect(asked.match(/Does sleep help memory/g)).toHaveLength(2); // the line and its title

    const unasked = render(seed(), <Papers topicId="t1" view="search" />);
    expect(unasked).not.toContain("Question:");
    expect(unasked).toContain("The PubMed search");

    expect(render(seed({ question: "Does sleep help memory?" }), <Papers topicId="t1" view="papers" />)).not.toContain("Question:");
  });

  it("gives a non-member the papers alone, whatever the address names", () => {
    const markup = render(seed({ member: false }), <Papers topicId="t1" view="search" />);

    expect(views(markup)).toEqual([]);
    expect(markup).not.toContain("Search PubMed");
    expect(markup).not.toContain(">Add by DOI or PMID<");
    expect(markup).not.toContain("The PubMed search");
    expect(markup).toContain("2021\u00a0Family1");
  });
});

describe("add paper", () => {
  it("shows the looked-up publication and offers to add it", () => {
    looked.publication = publication("b2", "Looked-up work");

    const markup = render(new QueryClient(), <AddPaperForm topicId="t1" onDone={() => {}} />);

    expect(markup).toContain("Looked-up work");
    expect(markup).toContain("DOI 10.1/b2 · PMID 12345678");
    expect(markup).toContain("What the trial found.");
    expect(markup).toContain("Optional. One PDF.");
    expect(markup).toContain("Add to topic");
  });

  it("shows the organization's seal on Add to topic only when a PDF goes with it", () => {
    looked.publication = publication("b2", "Looked-up work");

    const markup = render(new QueryClient(), <AddPaperForm topicId="t1" onDone={() => {}} />);

    expect(markup).not.toContain('data-badge="user-signature"');
    expect(markup).not.toContain('data-badge="org-seal"');
  });
});

describe("screening", () => {
  const paper = { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") };
  const screen = { id: "s1", authorId: "u2", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "It fits.", subject: { paperId: "p1" } } };
  const forVote = { content: { topicId: "t1", propId: "s1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } };
  const seed = (member: boolean, votes: unknown[]) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(paperScreeningQuery("t1", "p1").queryKey, [screen]);
    queryClient.setQueryData(topicVotesQuery("t1").queryKey, votes as never);
    signedIn(queryClient, member);
    return queryClient;
  };

  it("lists the paper's screening props with the caller's vote, and offers to change it and to propose another, not the forms", () => {
    const markup = render(seed(true, [forVote]), <Screening topicId="t1" paper={paper} member queue={false} />);

    expect(markup).toContain("Title and abstract");
    expect(markup).toContain("It fits.");
    expect(markup).toContain("1 for · Your vote: For");
    expect(markup).toContain(">Change your vote<");
    expect(markup).toContain(">Propose another screening<");
    expect(markup).not.toContain(">Propose and vote<");
    expect(markup).not.toContain(">Cast vote<");
  });

  it("draws the vote form open on a prop the member has not voted on", () => {
    const markup = render(seed(true, []), <Screening topicId="t1" paper={paper} member queue={false} />);

    expect(markup).toContain(">Cast vote<");
    expect(markup).toContain("Your position");
    expect(markup).not.toContain(">Change your vote<");
  });

  it("leaves a non-member the cards to read, with no form, change or proposal", () => {
    const markup = render(seed(false, []), <Screening topicId="t1" paper={paper} member={false} queue={false} />);

    expect(markup).toContain("It fits.");
    for (const control of [">Cast vote<", ">Change your vote<", ">Propose another screening<", ">Propose and vote<"])
      expect(markup).not.toContain(control);
  });

  it("says in the queue how many papers wait, and links back to the list", () => {
    const markup = render(seed(true, []), <Screening topicId="t1" paper={paper} member queue />);

    expect(markup).toContain('role="status"');
    expect(markup).toContain(">Back to the papers<");
  });

  it("says when the paper is not screened yet, and offers the form in its name's words", () => {
    const queryClient = new QueryClient();
    signedIn(queryClient, true);
    queryClient.setQueryData(topicVotesQuery("t1").queryKey, []);
    queryClient.setQueryData(papersQuery("t1").queryKey, [paper]);
    queryClient.setQueryData(paperScreeningQuery("t1", "p1").queryKey, []);

    const markup = render(queryClient, <Screening topicId="t1" paper={paper} member queue={false} />);

    expect(markup).toContain("Not screened yet");
    expect(markup).toContain("2021\u00a0Smith meets the topic&#x27;s criteria on its title and abstract.");
    expect(markup).toContain(">Propose and vote<");
    expect(markup).toContain("Your position");
  });
});
