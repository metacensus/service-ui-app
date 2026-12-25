import { Prop_Type, Vote_Position, type Grade, type Question, type VoteSigned } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createProp } = vi.hoisted(() => ({ createProp: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: { createProp } }));

import { memberListQuery } from "@/features/members/queries";
import { topicVotesQuery } from "@/hooks/useProps";
import { codedFailure } from "@/test/codedFailure";
import { methodologyQuery, questionGradesQuery } from "../data/review";
import { guidelinesQuery, proposeError, proposeGuideline } from "../hooks/useGuidelines";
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

const vote = { content: { propId: "prop:1", userId: "u2", position: Vote_Position.For } } as VoteSigned;

const draft: GuidelineDraft = {
  ...blankGuideline,
  text: "Genotype first.",
  evidence: [{ questionId: "evq:1" }],
  level: "strong",
  strength: "high",
};

const grade = (userId: string, value: string, reason: string) =>
  ({ topicId: "t1", questionId: "evq:1", userId, grade: value, reason, submitted: "2026-01-01T00:00:00Z" }) as Grade;

function render(
  member: boolean,
  grades: Grade[] | Error = [grade("u1", "strong", "Two trials agree."), grade("u2", "weak", "")],
  members: "ready" | "pending" | "failed" = "ready",
) {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  if (grades instanceof Error) {
    client.getQueryCache().build(client, { queryKey: [...questionGradesQuery("t1", "evq:1").queryKey] }).setState({ status: "error", error: grades });
  } else client.setQueryData(questionGradesQuery("t1", "evq:1").queryKey, grades);
  client.setQueryData(guidelinesQuery("t1").queryKey, [statement]);
  client.setQueryData(topicVotesQuery("t1").queryKey, [vote]);
  if (members === "ready") client.setQueryData(memberListQuery("t1").queryKey, [{ id: "u1" }, { id: "u2" }]);
  else if (members === "failed")
    client.getQueryCache().build(client, { queryKey: [...memberListQuery("t1").queryKey] }).setState({ status: "error", error: new Error("boom") });
  client.setQueryData(methodologyQuery(methodology.id).queryKey, withStrength);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <GuidelineStatements
        topicId="t1"
        questions={[answered, open]}
        people={[{ id: "u1", name: "Ada" }]}
        userId="u1"
        member={member}
      />
    </QueryClientProvider>,
  );
}

const refused = (status: number, code: string) =>
  codedFailure("POST", "/api/topic/t1/prop", status, code);

describe("GuidelineStatements", () => {
  it("lists each statement with its level, strength, votes and every holder's grade of the questions it rests on", () => {
    const markup = render(true);
    expect(markup).toContain("Genotype before prescribing clopidogrel.");
    expect(markup).toContain("Level: Strong");
    expect(markup).toContain("Strength: High");
    expect(markup).toContain("The published guideline gives Weak: Newer trials.");
    expect(markup).toContain("Question evq:1");
    expect(markup).toContain("Ada: Strong");
    expect(markup).toContain("Two trials agree.");
    expect(markup).toContain("u2: Weak");
    expect(markup).not.toContain("/answer");
    expect(markup).toContain("For");
    expect(markup).toContain("1 of 2 members");
    expect(markup).toContain(">Vote<");
  });

  it("names the members, with a retry, when they fail to load, and waits while they load", () => {
    const failed = render(true, undefined, "failed");
    expect(failed).toContain("Could not load the members the votes are counted out of.");
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("The votes could not be loaded.");
    expect(render(true, undefined, "pending")).toContain("Loading the tally");
  });

  it("offers a member the proposal, resting only on fully answered questions", () => {
    const markup = render(true);
    expect(markup).toContain("Propose a guideline statement");
    expect(markup).toMatch(/<button[^>]*type="submit"/);
    expect(markup).not.toContain("Question evq:2");
  });

  it("says why the holders' grades are refused, with no Try again", () => {
    const markup = render(false, refused(403, "not_member"));
    expect(markup).toContain("Only this topic&#x27;s members can see its grades.");
    expect(markup).not.toContain("Try again");
  });

  it("shows a non-member the list read-only", () => {
    const markup = render(false);
    expect(markup).toContain("Genotype before prescribing clopidogrel.");
    expect(markup).not.toContain("<form");
    expect(markup).not.toContain(">Vote<");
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
