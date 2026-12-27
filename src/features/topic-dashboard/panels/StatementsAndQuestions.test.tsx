import { evidenceQuestionsQuery } from "@/features/analysis";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { Prop_Type, Vote_Position, type Question } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import StatementsAndQuestions from "./StatementsAndQuestions";

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
vi.mock("@/hooks/useGetUserId", async () => {
  const { loaded } = await import("../queryFixtures");
  return { useSelf: () => loaded({ id: "a" }) };
});

type Field = { name: string; people: string[]; statement: string; question: string; category: string };
const fields: Field[] = [
  { name: "orchard pollination", people: ["a", "b", "c", "d"], statement: "Hive density raises yield", question: "Does hive density raise yield?", category: "Yield" },
  { name: "bridge fatigue", people: ["a", "b", "c", "d"], statement: "Welded joints fail first", question: "Do welded joints fail first?", category: "Joints" },
];

const mockMembers = vi.hoisted(() => ({ list: [] as { id: string; joined: string; user: { name: string } }[] }));
vi.mock("@/features/members", async (importOriginal) => {
  const { loaded } = await import("../queryFixtures");
  return {
    ...(await importOriginal<typeof import("@/features/members")>()),
    useTopicMembers: () => ({ ...loaded(mockMembers.list), members: mockMembers.list }),
  };
});

const vote = (propId: string, userId: string, position: Vote_Position) => ({
  recorded: "2026-06-01T00:00:00Z",
  content: { topicId: "t1", propId, userId, position, explanation: "", citations: [] },
});

function render(field: Field, data: { unread?: boolean; noMembers?: boolean; statements?: boolean; guideline?: boolean; questions?: Question[]; votes?: boolean }) {
  mockMembers.list = field.people.map((id) => ({ id, joined: "2026-01-01T00:00:00Z", user: { name: `Person ${id}` } }));
  if (data.noMembers) mockMembers.list = [];
  const client = new QueryClient();
  if (data.unread)
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <StatementsAndQuestions topicId="t1" />
      </QueryClientProvider>
    );
  client.setQueryData(propsQuery("t1").queryKey, [
    ...(data.statements
      ? [{ id: "s1", authorId: "a", recorded: "2026-05-01T00:00:00Z", content: { topicId: "t1", type: Prop_Type.Statement, description: field.statement } }]
      : []),
    ...(data.guideline
      ? [{ id: "g1", authorId: "a", recorded: "2026-05-02T00:00:00Z", content: { topicId: "t1", type: Prop_Type.GuidelineStatement, description: "A guideline", guideline: { level: "Moderate", strength: "Strong", evidence: [], reason: "", publishedLevel: "" } } }]
      : []),
    { id: "q", authorId: "a", recorded: "2026-04-01T00:00:00Z", content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: "the question" } },
  ]);
  client.setQueryData(
    topicVotesQuery("t1").queryKey,
    data.votes ? [vote("s1", "a", Vote_Position.For), vote("s1", "b", Vote_Position.For), vote("s1", "c", Vote_Position.Against)] : []
  );
  client.setQueryData(evidenceQuestionsQuery("t1").queryKey, data.questions ?? []);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <StatementsAndQuestions topicId="t1" />
    </QueryClientProvider>
  );
}

describe.each(fields)("StatementsAndQuestions, $name", (field) => {
  const questions = [
    {
      id: "q1",
      topicId: "t1",
      text: field.question,
      category: field.category,
      paperIds: ["p1", "p2", "p3"],
      holders: [
        { userId: "a", held: true, submitted: "2026-06-01T00:00:00Z" },
        { userId: "b", held: true },
      ],
    },
    { id: "q2", topicId: "t1", text: "Unclaimed one", category: "", paperIds: [], holders: [] },
  ] as unknown as Question[];

  it("draws a busy topic: each statement's bar over its members, its for count, a guideline's level, and the questions", () => {
    const html = render(field, { statements: true, guideline: true, votes: true, questions });
    expect(html).toContain(field.statement);
    expect(html).toContain("2 of 4 members for</b> · 1 against · 0 abstained · 1 not voted");
    expect(html).toContain('aria-label="2 for, 1 against, 0 abstained, 1 not voted, of 4 members"');
    expect(html).toContain("Moderate");
    expect(html).toContain('href="/topics/t1/topic-consensus-statements"');
    expect(html).toContain("All 2 statements");
    expect(html).toContain(field.question);
    expect(html).toContain('href="/topics/t1/topic-analysis/questions/q1"');
    expect(html).toMatch(new RegExp(`${field.category} · 3 papers · Held by .*Person a.*, .*Person b.* · 1 of 2 holders submitted`));
    expect(html).toContain("0 papers · Unclaimed");
    expect(html).toContain("All 2 evidence questions");
    expect(html).toContain('href="/topics/t1/topic-analysis?state=unclaimed"');
    expect(html).toContain("1 unclaimed question");
    expect(html.indexOf("A guideline")).toBeLessThan(html.indexOf(field.statement));
  });

  it("draws a topic that is only papers: both panels empty, each naming its next step", () => {
    const html = render(field, {});
    expect(html).toContain("No statements yet.");
    expect(html).toContain("Propose a statement");
    expect(html).toContain("No evidence questions yet.</p><div class=\"mc-view-state-body\">The topic can hold papers without one.");
    expect(html).toContain("Open Analysis");
    expect(html).not.toContain("All 0");
  });

  it("shows no unclaimed link when every question is held", () => {
    const html = render(field, { questions: questions.filter((question) => question.holders.length > 0) });
    expect(html).toContain("All 1 evidence question");
    expect(html).not.toContain("state=unclaimed");
  });

  it("reads as loading before its reads arrive", () => {
    const html = render(field, { unread: true });
    expect(html).toContain("Loading the statements");
    expect(html).toContain("Loading the evidence questions");
  });

  it("says a statement has no members to count while the topic has none", () => {
    expect(render(field, { statements: true, noMembers: true })).toContain("No members to count yet");
  });
});
