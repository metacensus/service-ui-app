import { Prop_Type, type Grade, type Question } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/members", () => ({
  useTopicMembers: () => ({ members: [{ id: "u1" }] }),
  memberName: (m: { id: string }) => (m.id === "u1" ? "Ada" : m.id),
}));

import { codedFailure } from "@/test/codedFailure";
import { methodologyQuery, questionGradesQuery } from "../data/review";
import { evidenceQuestionsQuery } from "../hooks/useEvidenceQuestions";
import { methodology } from "../model/fixtures";
import GuidelineFacts from "./GuidelineFacts";
import type { Prop } from "../../../../types/Prop";

const withStrength = { ...methodology, strengthScaleId: "scal:level" };

const question: Question = {
  id: "evq:1",
  topicId: "t1",
  methodologyId: methodology.id,
  text: "Question evq:1",
  category: "Efficacy",
  paperIds: [],
  holders: [{ topicId: "t1", questionId: "evq:1", userId: "u1", held: true, submitted: "2026-01-01T00:00:00Z" }],
};

const statement: Prop = {
  id: "prop:1",
  authorId: "u1",
  recorded: "2026-02-01T00:00:00Z",
  content: {
    topicId: "t1",
    type: Prop_Type.GuidelineStatement,
    description: "Genotype before prescribing clopidogrel.",
    guideline: { level: "strong", strength: "high", evidence: [{ questionId: "evq:1" }], reason: "Newer trials.", publishedLevel: "weak" },
  },
};

const grade = (userId: string, value: string, reason: string) =>
  ({ topicId: "t1", questionId: "evq:1", userId, grade: value, reason, submitted: "2026-01-01T00:00:00Z" }) as Grade;

function render(grades: Grade[] | Error = [grade("u1", "strong", "Two trials agree."), grade("u2", "weak", "")], questions?: Error) {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const failed = (key: readonly unknown[], error: Error) =>
    client.getQueryCache().build(client, { queryKey: [...key] }).setState({ status: "error", error });
  if (grades instanceof Error) failed(questionGradesQuery("t1", "evq:1").queryKey, grades);
  else client.setQueryData(questionGradesQuery("t1", "evq:1").queryKey, grades);
  if (questions) failed(evidenceQuestionsQuery("t1").queryKey, questions);
  else client.setQueryData(evidenceQuestionsQuery("t1").queryKey, [question]);
  client.setQueryData(methodologyQuery(methodology.id).queryKey, withStrength);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <GuidelineFacts topicId="t1" statement={statement} />
    </QueryClientProvider>,
  );
}

describe("GuidelineFacts", () => {
  it("shows the level, the strength, the published level and every holder's grade of the questions it rests on", () => {
    const markup = render();
    expect(markup).toContain("Level: Strong");
    expect(markup).toContain("Strength: High");
    expect(markup).toContain("The published guideline gives Weak: Newer trials.");
    expect(markup).toMatch(/<h3[^>]*>Rests on<\/h3>/);
    expect(markup).toContain("Question evq:1");
    expect(markup).toContain("Ada: Strong");
    expect(markup).toContain("Two trials agree.");
    expect(markup).toContain("u2: Weak");
    expect(markup).not.toContain("/answer");
  });

  it("says why the holders' grades are refused, with no Try again", () => {
    const markup = render(codedFailure("GET", "/api/topic/t1/question/evq:1/grade", 403, "not_member"));
    expect(markup).toContain("Only this topic&#x27;s members can see its grades.");
    expect(markup).not.toContain("Try again");
  });

  it("says when the questions it rests on could not be read", () => {
    const markup = render([], new Error("down"));
    expect(markup).toContain("The questions this statement rests on could not be loaded.");
    expect(markup).toContain("Try again");
  });
});
