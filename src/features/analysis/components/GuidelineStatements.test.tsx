import { ToastProvider } from "@metacensus/library-ui";
import { Prop_Type, type Question } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createProp } = vi.hoisted(() => ({ createProp: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: { createProp } }));

vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { codedFailure } from "@/test/codedFailure";
import { methodologyQuery, guidelinesQuery } from "../queries";
import { proposeError, proposeGuideline } from "../hooks/useGuidelines";
import { methodology } from "../model/fixtures";
import { answeredQuestions, blankGuideline, guidelineErrors, scalesOf, type GuidelineDraft } from "../model/guideline";
import GuidelineStatements from "./GuidelineStatements";
import type { Prop } from "../../../../types/Prop";

const withStrength = { ...methodology, strengthScaleId: "scal:level" };

const question = (id: string, submitted: (string | undefined)[]): Question => ({
  id,
  topicId: "t1",
  methodologyId: methodology.id,
  text: `Question ${id}`,
  category: "Efficacy",
  paperIds: [],
  holders: submitted.map((at, i) => ({ topicId: "t1", questionId: id, userId: `u${i}`, held: true, submitted: at })),
});

const answered = question("evq:1", ["2026-01-01T00:00:00Z"]);
const open = question("evq:2", ["2026-01-01T00:00:00Z", undefined]);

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

const draft: GuidelineDraft = {
  ...blankGuideline,
  text: "Genotype first.",
  evidence: [{ questionId: "evq:1" }],
  level: "strong",
  strength: "high",
};

function render(member: boolean, statements: Prop[] = [statement]) {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData(guidelinesQuery("t1").queryKey, statements);
  client.setQueryData(methodologyQuery(methodology.id).queryKey, withStrength);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <GuidelineStatements topicId="t1" questions={[answered, open]} member={member} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const refused = (status: number, code: string) =>
  codedFailure("POST", "/api/topic/t1/prop", status, code);

describe("GuidelineStatements", () => {
  it("counts the guideline statements as a link to where they are voted on", () => {
    const markup = render(true);
    expect(markup).toContain(">1 guideline statement, voted on Statements<");
    expect(markup).toContain('href="/topics/t1/topic-consensus-statements"');
    expect(markup).not.toContain(">Vote<");
    expect(render(true, [statement, { ...statement, id: "prop:2" }])).toContain(">2 guideline statements, voted on Statements<");
  });

  it("offers a member the proposal, resting only on fully answered questions", () => {
    const markup = render(true);
    expect(markup).toContain("Propose a guideline statement");
    expect(markup).toMatch(/<button[^>]*type="submit"/);
    expect(markup).not.toContain("Question evq:2");
  });

  it("shows a non-member the count and no proposal", () => {
    const markup = render(false);
    expect(markup).toContain("1 guideline statement, voted on Statements");
    expect(markup).not.toContain("<form");
  });

  it("says when there are none", () => {
    expect(render(false, [])).toContain("No guideline statements yet.");
  });
});

describe("answeredQuestions", () => {
  it("offers a question only once every holder has submitted", () => {
    expect(answeredQuestions([answered, open, question("evq:3", [])])).toEqual([answered]);
  });
});

describe("guidelineErrors", () => {
  it("asks for a strength only where the methodology has a strength scale", () => {
    const unstrengthened = { ...draft, strength: "" };
    expect(guidelineErrors(unstrengthened, scalesOf(methodology))).toEqual({});
    expect(guidelineErrors(unstrengthened, scalesOf(withStrength))).toHaveProperty("strength");
  });

  it("asks for the text, the questions and a level on the scale", () => {
    expect(Object.keys(guidelineErrors({ ...blankGuideline, level: "na" }, scalesOf(methodology))).sort()).toEqual([
      "evidence",
      "level",
      "text",
    ]);
  });

  it("asks for a reason exactly when the published level is set and differs", () => {
    const scales = scalesOf(withStrength);
    expect(guidelineErrors({ ...draft, publishedLevel: "weak" }, scales)).toHaveProperty("reason");
    expect(guidelineErrors({ ...draft, publishedLevel: "strong" }, scales)).toEqual({});
    expect(guidelineErrors({ ...draft, publishedLevel: "weak", reason: "Newer trials." }, scales)).toEqual({});
  });
});

describe("proposeGuideline", () => {
  beforeEach(() => createProp.mockReset().mockResolvedValue({}));

  it("proposes a guideline statement with its guideline, a reason only where the levels differ", async () => {
    await proposeGuideline("t1", { ...draft, publishedLevel: "strong", reason: "left over" });
    expect(createProp).toHaveBeenCalledWith({
      topicId: "t1",
      content: {
        topicId: "t1",
        type: Prop_Type.GuidelineStatement,
        description: "Genotype first.",
        guideline: { level: "strong", strength: "high", evidence: [{ questionId: "evq:1" }], reason: "", publishedLevel: "strong" },
      },
    });
  });

  it("keeps the reason where the published level differs", async () => {
    await proposeGuideline("t1", { ...draft, publishedLevel: "weak", reason: "Newer trials." });
    expect(createProp.mock.calls[0]![0].content.guideline).toMatchObject({ publishedLevel: "weak", reason: "Newer trials." });
  });
});

describe("proposeError", () => {
  it.each([
    [refused(422, "invalid_content"), "A chosen question is no longer fully answered"],
    [refused(403, "not_member"), "Only this topic's members can propose a guideline statement."],
    [refused(400, "guideline_invalid"), "The guideline can't be saved as it is."],
  ])("reads %s through the refusal map", (error, words) => {
    expect(proposeError(error)).toContain(words);
  });
});
