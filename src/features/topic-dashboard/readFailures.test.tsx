import { evidenceQuestionsQuery } from "@/features/analysis";
import { judgmentsQuery, resultsQuery, reviewSetsQuery, runsQuery } from "@/features/extraction";
import { memberListQuery, userQuery } from "@/features/members/queries";
import { papersQuery, screeningQuery } from "@/features/papers";
import { protocolQuery } from "@/features/protocol/data/queries";
import { propsQuery, topicVotesQuery, voteKey } from "@/hooks/useProps";
import { Prop_Type, RunPaper_Outcome, Vote_Position } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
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

/** The dashboard's panels in page order, each with what it shows once every read has arrived. */
const PANELS = [
  { panel: "band", opens: 'aria-label="New in this topic"' },
  { panel: "counts", opens: "aria-label=\"The topic&#x27;s pages\"" },
  { panel: "open", opens: ">Open for you<" },
  { panel: "question", opens: ">Scientific question<" },
  { panel: "protocol", opens: ">Protocol<" },
  { panel: "papers", opens: ">Papers</h2>" },
  { panel: "statements", opens: ">Consensus statements<" },
  { panel: "evidence", opens: ">Evidence questions<" },
  { panel: "activity", opens: ">Activity<" },
  { panel: "run", opens: ">Run<" },
  { panel: "members", opens: ">Members<" },
] as const;
type Panel = (typeof PANELS)[number]["panel"];

/** The reads the dashboard makes, each by the panels that say they could not draw their part of it. */
const FAILING: Record<string, Panel[]> = {
  papers: ["band", "counts", "open", "papers", "activity", "members"],
  props: ["band", "counts", "open", "question", "statements", "activity", "members"],
  votes: ["band", "counts", "papers", "statements", "activity", "members"],
  screening: ["open", "papers"],
  myVotes: ["open"],
  runs: ["band", "counts", "open", "papers", "activity", "run"],
  questions: ["counts", "evidence"],
  members: ["band", "counts", "open", "question", "papers", "statements", "evidence", "activity", "members"],
  results: ["run"],
  reviewSets: ["open", "run"],
  judgments: ["open", "run"],
  protocol: ["protocol"],
  questionVotes: ["question"],
};

type Field = { name: string; question: string; statement: string; evidenceQuestion: string; run: string; section: string; people: [string, string] };
const fields: Field[] = [
  {
    name: "orchard pollination",
    question: "Does hive density raise yield?",
    statement: "Hive density raises yield",
    evidenceQuestion: "Which hive layout sets the most fruit?",
    run: "orchard-pass-2",
    section: "Orchard design",
    people: ["Ada Orchard", "Ben Hive"],
  },
  {
    name: "bridge fatigue",
    question: "Do welded joints fail first?",
    statement: "Welded joints fail first",
    evidenceQuestion: "Which joint detail lasts the most cycles?",
    run: "girder-pass-2",
    section: "Girder design",
    people: ["Ada Girder", "Ben Rivet"],
  },
];

const T = "t1";
const paper = (id: string) => ({
  id,
  topicId: T,
  publicationId: `pub-${id}`,
  authorId: "8",
  recorded: "2026-02-01T00:00:00Z",
  publication: { id: `pub-${id}`, identifiers: [], title: "", journal: "", published: { year: "2024", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [{ lastName: "Smith", foreName: "A" }] },
});
const prop = (id: string, type: Prop_Type, description: string, recorded: string, subject?: { paperId: string }) => ({
  id,
  authorId: "8",
  recorded,
  content: { topicId: T, type, description, ...(subject && { subject }) },
});
const vote = (propId: string, userId: string, recorded: string) => ({
  recorded,
  content: { topicId: T, propId, userId, position: Vote_Position.For, explanation: "", citations: [] },
});

const data = (field: Field) => ({
  papers: [paper("p1"), paper("p2")],
  props: [
    prop("q", Prop_Type.TopicQuestion, field.question, "2026-01-02T00:00:00Z"),
    prop("s1", Prop_Type.Statement, field.statement, "2026-01-03T00:00:00Z"),
  ],
  screening: [prop("sc1", Prop_Type.PaperScreen, "", "2026-02-02T00:00:00Z", { paperId: "p1" })],
  votes: [vote("s1", "8", "2026-02-03T00:00:00Z")],
  myVotes: [vote("sc1", "7", "2026-01-20T00:00:00Z")],
  runs: [{ id: "r1", name: field.run, recorded: "2026-02-04T00:00:00Z", seal: {}, topicId: T, userId: "8", engine: { name: "any-engine", version: "1" }, papers: [{ paperId: "p1", outcome: RunPaper_Outcome.Extracted }] }],
  questions: [{ id: "e1", text: field.evidenceQuestion, category: "A group", recorded: "2026-02-05T00:00:00Z", paperIds: ["p1"], holders: [{ userId: "8", held: true, submitted: false }] }],
  members: [
    { id: "7", joined: "2026-01-01T00:00:00Z" },
    { id: "8", joined: "2026-01-01T00:00:00Z" },
  ],
  results: [{ paperId: "p1", rows: 3 }],
  reviewSets: [{ paperId: "p1", reviewItems: [{ key: "k1", selected: true }] }],
  judgments: [],
  protocol: { id: "prtc:1", topicId: T, sections: [{ sectionId: "psec:1", title: field.section, elements: [] }] },
  questionVotes: [vote("q", "8", "2026-02-03T00:00:00Z")],
});

/** What the page shows once every read has arrived, by the text each panel draws from its own reads. */
const content = (field: Field): Record<Panel, string | RegExp> => ({
  band: "Since you joined",
  counts: "2 members",
  open: "without your vote",
  question: field.question,
  protocol: field.section,
  papers: "In the topic",
  statements: field.statement,
  evidence: field.evidenceQuestion,
  activity: "recorded a run",
  run: field.run,
  members: field.people[1],
});

/** The dashboard over `field`'s records, with the reads named in `failing` answering with an error, as its markup and the text of each panel. */
function draw(field: Field, failing: readonly string[] = []) {
  // A failed read stays failed on mount, as one that has been retried in the page does.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const d = data(field);
  const reads: Record<string, [QueryKey, unknown]> = {
    papers: [papersQuery(T).queryKey, d.papers],
    props: [propsQuery(T).queryKey, d.props],
    votes: [topicVotesQuery(T).queryKey, d.votes],
    screening: [screeningQuery(T).queryKey, d.screening],
    myVotes: [topicVotesQuery(T, "7").queryKey, d.myVotes],
    runs: [runsQuery(T).queryKey, d.runs],
    questions: [evidenceQuestionsQuery(T).queryKey, d.questions],
    members: [memberListQuery(T).queryKey, d.members],
    results: [resultsQuery(T, "r1").queryKey, d.results],
    reviewSets: [reviewSetsQuery(T, "r1").queryKey, d.reviewSets],
    judgments: [judgmentsQuery(T, "r1").queryKey, d.judgments],
    protocol: [protocolQuery(T).queryKey, d.protocol],
    questionVotes: [voteKey(T, "q"), d.questionVotes],
  };
  for (const [name, [key, value]] of Object.entries(reads)) {
    if (failing.includes(name)) client.getQueryCache().build(client, { queryKey: key }).setState({ status: "error", error: new Error("500") });
    else client.setQueryData(key, value);
  }
  field.people.forEach((person, i) => client.setQueryData(userQuery(String(i + 7)).queryKey, { id: String(i + 7), name: person } as never));
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <TopicDashboard topicId={T} />
    </QueryClientProvider>
  ).replaceAll("<!-- -->", "");
  return html;
}

/** The dashboard over `field`'s records, with the read named `failing` answering with an error, as the text of each panel. */
function render(field: Field, failing?: string) {
  const html = draw(field, failing ? [failing] : []);
  const starts = PANELS.map(({ opens }) => html.indexOf(opens));
  const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return Object.fromEntries(
    PANELS.map(({ panel }, i) => [panel, text(html.slice(starts[i], starts.slice(i + 1).find((at) => at > starts[i]!) ?? html.length))])
  ) as Record<Panel, string>;
}

const says = (text: string, what: string | RegExp) => (typeof what === "string" ? text.includes(what) : what.test(text));

describe.each(fields)("the dashboard of $name, read by read", (field) => {
  it("says once that the topic could not load, with one retry and no panel, when every record read fails", () => {
    const html = draw(field, ["papers", "props", "votes", "runs", "questions", "members"]);
    expect(html.match(/Could not load/g)).toHaveLength(1);
    expect(html).toContain("Could not load this topic");
    // A Button holds its words twice, the shown ones and a hidden copy that sizes it.
    expect(html.match(/mc-swap-fade"><span>Try again</g)).toHaveLength(1);
    for (const { opens } of PANELS) expect(html).not.toContain(opens);
  });

  it("draws every panel from its reads when none fails", () => {
    const panels = render(field);
    for (const { panel } of PANELS) {
      expect(says(panels[panel], content(field)[panel]), `${panel} shows its content`).toBe(true);
      expect(panels[panel], `${panel} has nothing to retry`).not.toMatch(/could not load/i);
    }
  });

  it.each(Object.entries(FAILING))("a failed %s read shows in the panels that use it, and every other panel is drawn", (read, failing) => {
    const panels = render(field, read);
    for (const { panel } of PANELS) {
      if (failing.includes(panel)) expect(panels[panel], `${panel} says it could not load`).toMatch(/could not load/i);
      else {
        expect(panels[panel], `${panel} has nothing to retry`).not.toMatch(/could not load/i);
        expect(says(panels[panel], content(field)[panel]), `${panel} shows its content`).toBe(true);
      }
    }
  });

  it("draws members, statements, questions, the run and the counts that do not count papers when the paper list fails", () => {
    const panels = render(field, "papers");
    expect(panels.members).toContain(field.people[1]);
    expect(panels.members).toContain("joined");
    expect(panels.statements).toContain(field.statement);
    expect(panels.evidence).toContain(field.evidenceQuestion);
    expect(panels.question).toContain(field.question);
    expect(panels.run).toContain(field.run);
    expect(panels.run).toContain("3");
    expect(panels.counts).toContain("1 run");
    expect(panels.counts).toContain("1 evidence question");
    expect(panels.counts).toContain("1 statement");
    expect(panels.counts).toMatch(/Could not load the papers/);
    expect(panels.band).toContain("Since you joined");
    expect(panels.band).toMatch(/1 run recorded/);
    expect(panels.band).toMatch(/Could not load the papers/);
    expect(panels.open).toContain("Could not load the papers with no screening proposed");
  });
});
