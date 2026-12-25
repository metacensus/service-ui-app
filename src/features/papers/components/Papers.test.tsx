import { Identifier_Scheme, Prop_Type, type Publication, Vote_Position } from "@metacensus/library-api";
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
vi.mock("@/components/forms/CreateProtocol/BulkImportPapers", () => ({ BulkImportPapers: () => null }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/routerLink", () => ({ useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }) }));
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

import { canSignQuery } from "@/hooks/useCanSign";
import { memberListQuery } from "@/features/members/queries";
import { topicVotesQuery } from "@/hooks/useProps";
import appQueryClient from "@/lib/queryClient";
import { papersQuery } from "../data/papers";
import { publicationsOf } from "../model/names";
import { paperScreeningQuery, screeningQuery } from "../data/screening";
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
  queryClient.setQueryData(["user-self"], { id: "u1" });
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

  it("shows each paper's publication and that no screening is proposed on it", () => {
    const queryClient = new QueryClient();
    signedIn(queryClient, false);
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", recorded: "2026-03-01T00:00:00Z", publication: publication("b1", "Cannabis and sleep") },
    ]);
    queryClient.setQueryData(screeningQuery("t1").queryKey, []);

    const markup = render(queryClient, <Papers topicId="t1" />);

    expect(markup).toContain("2021\u00a0Smith");
    expect(markup).toContain("Jane Smith");
    expect(markup).toContain("DOI 10.1/b1 · PMID 12345678");
    expect(markup).toContain("Search papers.");
    expect(markup).toContain("Not proposed");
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
  ])("offers Import, Add paper and Screen to %s alone", (_, member) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, [
      { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") },
    ]);
    signedIn(queryClient, member);

    const markup = render(queryClient, <Papers topicId="t1" />);

    for (const control of [">Import from PubMed<", ">Add paper<", 'aria-label="Screen 2021\u00a0Smith"'])
      expect(markup.includes(control)).toBe(member);
  });

  it.each([
    ["a member", true, "Add a paper by its DOI or PMID, or import papers from PubMed."],
    ["a non-member", false, "The topic&#x27;s members add its papers."],
  ])("says when the topic has no papers, and to %s who adds them", (_, member, copy) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(papersQuery("t1").queryKey, []);
    signedIn(queryClient, member);

    const markup = render(queryClient, <Papers topicId="t1" />);

    expect(markup).toContain("No papers yet");
    expect(markup).toContain(copy);
  });
});

describe("add paper", () => {
  it("shows the looked-up publication and offers to add it", () => {
    looked.publication = publication("b2", "Looked-up work");

    const markup = render(new QueryClient(), <AddPaperForm topicId="t1" onDone={() => {}} />);

    expect(markup).toContain("Looked-up work");
    expect(markup).toContain("DOI 10.1/b2 · PMID 12345678");
    expect(markup).toContain("What the trial found.");
    expect(markup).toContain("Optional. One PDF, at most 32 MiB");
    expect(markup).toContain("Add to topic");
  });

  it("shows the organization's seal on Add to topic only when a PDF goes with it", () => {
    looked.publication = publication("b2", "Looked-up work");

    const markup = render(new QueryClient(), <AddPaperForm topicId="t1" onDone={() => {}} />);

    expect(markup).not.toContain('data-badge="user-signature"');
    expect(markup).not.toContain('data-badge="org-signature"');
  });
});

describe("screening", () => {
  const paper = { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", publication: publication("b1", "Cannabis and sleep") };

  it("lists the paper's screening props with the caller's vote, and offers another screening rather than the form", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(paperScreeningQuery("t1", "p1").queryKey, [
      { id: "s1", authorId: "u2", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "It fits.", subject: { paperId: "p1" } } },
    ]);
    queryClient.setQueryData(topicVotesQuery("t1").queryKey, [
      { content: { topicId: "t1", propId: "s1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } },
    ]);
    signedIn(queryClient, true);

    const markup = render(queryClient, <Screening topicId="t1" paper={paper} />);

    expect(markup).toContain("Title and abstract");
    expect(markup).toContain("It fits.");
    expect(markup).toContain("1 for · Your vote: For");
    expect(markup).toContain(">Change your vote<");
    expect(markup).toContain(">Propose another screening<");
    expect(markup).not.toContain(">Propose and vote<");
  });

  it("says when the paper is not screened yet, and offers the form in its name's words", () => {
    const queryClient = new QueryClient();
    signedIn(queryClient, true);
    queryClient.setQueryData(topicVotesQuery("t1").queryKey, []);
    queryClient.setQueryData(papersQuery("t1").queryKey, [paper]);
    queryClient.setQueryData(paperScreeningQuery("t1", "p1").queryKey, []);

    const markup = render(queryClient, <Screening topicId="t1" paper={paper} />);

    expect(markup).toContain("Not screened yet");
    expect(markup).toContain("2021\u00a0Smith meets the topic&#x27;s criteria on its title and abstract.");
    expect(markup).toContain(">Propose and vote<");
    expect(markup).toContain("Your position");
  });
});
