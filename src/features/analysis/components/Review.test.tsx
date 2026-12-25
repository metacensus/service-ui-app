import { MethodologyCriterion_Reason, type Answer, type Grade, type Hold } from "@metacensus/library-api";
import type { PdfMark, PdfTarget } from "@metacensus/library-ui/pdf";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { codedFailure } from "@/test/codedFailure";

type ButtonProps = ComponentProps<"button">;
type MenuProps = { trigger: ReactNode; onAction?: (id: string) => void };

const { api, navigate, seen } = vi.hoisted(() => ({
  api: {
    getPaper: vi.fn(),
    unsigned: {
      getQuestion: vi.fn(),
      getMethodology: vi.fn(),
      listAnswers: vi.fn(),
      listGrades: vi.fn(),
      setAnswer: vi.fn(),
      setGrade: vi.fn(),
      setHold: vi.fn(() => Promise.resolve()),
    },
  },
  navigate: vi.fn(() => Promise.resolve()),
  // A server render runs no handler: the elements' props are kept to call.
  seen: { buttons: [] as ButtonProps[], menus: [] as MenuProps[] },
}));
vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: api,
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children, search }: { children: ReactNode; search?: { criterion?: string } }) => (
    <a data-criterion={search?.criterion}>{children}</a>
  ),
  Navigate: ({ to, params }: { to: string; params: Record<string, string> }) => (
    <a data-navigate={to.replace(/\$(\w+)/g, (_, key: string) => params[key]!)} />
  ),
}));
vi.mock("@metacensus/library-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@metacensus/library-ui")>();
  return {
    ...actual,
    Button: (props: ComponentProps<typeof actual.Button>) => {
      seen.buttons.push(props as ButtonProps);
      return <actual.Button {...props} />;
    },
    Menu: (props: ComponentProps<typeof actual.Menu<string>>) => {
      seen.menus.push(props as MenuProps);
      return <actual.Menu {...props} />;
    },
  };
});
// pdf.js needs a browser; the stub lists the marks it is given and its target.
// A paper's name is library-ui's, read from the topic's papers; the page's own lines are what is held here.
vi.mock("@/features/papers", () => {
  const name = (id: string) => (id === "papr:1" ? "2021 Smith" : id);
  return { PaperLink: ({ paperId }: { paperId: string }) => <a>{name(paperId)}</a>, useTopicPapers: () => ({ name }) };
});
vi.mock("./SubmittedEnd", () => ({ SubmittedEnd: () => <p>What comes next</p> }));
vi.mock("@metacensus/library-ui/pdf", () => ({
  PdfReader: ({ marks, target }: { marks: PdfMark[]; target?: PdfTarget }) => (
    <ul data-testid="reader" data-target={target && "mark" in target ? target.mark : ""}>
      {marks.map((mark) => (
        <li key={mark.id}>{mark.label}</li>
      ))}
    </ul>
  ),
}));
vi.mock("@/features/pdf-reader", () => ({}));

import {
  answersQuery,
  gradesQuery,
  methodologyQuery,
  walkQuestionQuery,
} from "../data/review";
import { ACROSS, choose, type Choices } from "../model/review";
import { data, methodology, ordered, question } from "../model/fixtures";
import { OpenWalkPage } from "./OpenWalk";
import { OverallStep, OverallStepPage } from "./OverallStep";
import { PaperStep, PaperStepPage } from "./PaperStep";
import { Held, QuestionReview, useReview } from "./QuestionReview";

const heading = { title: "Clopidogrel and CYP2C19", publicationId: "pub:1" };

const button = (label: string) => {
  const found = [...seen.buttons].reverse().find((props) => props.children === label);
  if (!found) throw new Error(`no button ${label}`);
  return found;
};
const click = (label: string) =>
  button(label).onClick?.({ preventDefault: () => {} } as Parameters<NonNullable<ButtonProps["onClick"]>>[0]);

const refusal = (status: number, code: string) =>
  codedFailure("POST", "/api/topic/topc:1/question/evq:1/grade", status, code, code);

beforeEach(() => {
  vi.clearAllMocks();
  seen.buttons = [];
  seen.menus = [];
});

const step = (
  choices: Choices,
  index: number,
  paperId = "papr:1",
  more: Partial<ComponentProps<typeof PaperStep>> = {},
) =>
  renderToStaticMarkup(
    <PaperStep
      topicId="topc:1"
      question={question}
      paperId={paperId}
      heading={heading}
      criteria={ordered}
      choices={choices}
      index={index}
      onChoose={() => {}}
      onJump={() => {}}
      onStep={() => {}}
      data={data}
      source={{ url: "/paper.pdf", sha256: "abc" }}
      onShow={() => {}}
      {...more}
    />,
  );

/** The answers the server holds for `choices`, all the caller's. */
const stored = (choices: Choices): Answer[] =>
  Object.entries(choices).flatMap(([paperId, drafts]) =>
    Object.entries(drafts).map(([criterionId, draft]) => ({
      topicId: "topc:1",
      questionId: "evq:1",
      paperId,
      criterionId,
      userId: "u1",
      ...draft,
    })),
  );

/** Wraps a page in the walk's state, as `QuestionReview` would. */
const held = (page: ReactNode, choices: Choices = {}, submitted?: string) => (
  <Held
    topicId="topc:1"
    questionId="evq:1"
    userId="u1"
    answers={stored(choices)}
    grade={submitted ? { topicId: "topc:1", questionId: "evq:1", userId: "u1", grade: "", reason: "", submitted } : null}
  >
    {page}
  </Held>
);

const answered = (paperIds: readonly string[]): Choices => {
  let choices: Choices = {};
  for (const paperId of paperIds)
    for (const { criterion, options } of ordered)
      choices = choose(choices, paperId, criterion.criterionId, { value: options[0]!.value, reason: "As read." });
  return choices;
};

const disabledSubmit = (html: string) => /<button[^>]*type="submit"[^>]*disabled/.test(html);

describe("PaperStep", () => {
  it("jumps to the criterion the menu names", () => {
    const onJump = vi.fn();
    step({}, 0, "papr:1", { onJump });
    seen.menus.at(-1)?.onAction?.("2");
    expect(onJump).toHaveBeenCalledWith(2);
  });

  it("asks the PDF to show a value's evidence, and points the reader at it", () => {
    const onShow = vi.fn();
    step({}, 0, "papr:1", { onShow });
    click("Show in the PDF");
    expect(onShow).toHaveBeenCalledWith("pelm:genotyped#0");
    expect(step({}, 0, "papr:1", { shown: { mark: "pelm:genotyped#0", jump: 1 } })).toContain(
      'data-target="pelm:genotyped#0"',
    );
  });

  it("steps where Next leads", () => {
    const onStep = vi.fn();
    step(choose({}, "papr:1", "crit:bias", { value: "low" }), 0, "papr:1", { onStep });
    click("Next criterion");
    expect(onStep).toHaveBeenCalledWith({ to: "criterion", index: 1 });
  });

  it("says when the paper is not among the question's papers", () => {
    const html = step({}, 0, "papr:9");
    expect(html).toContain("not among the question");
    expect(html).not.toContain("Next paper");
  });

  it("shows the paper, its count, the question and its data beside the PDF", () => {
    const html = step({}, 0);
    expect(html).toContain("Paper 1 of 2");
    expect(html).toMatch(/<h2[^>]*><a>2021 Smith<\/a><\/h2>/);
    expect(html).toContain("Clopidogrel and CYP2C19");
    expect(html).toContain(question.text);
    expect(html).toContain("Patients genotyped");
    expect(html).toContain("<li>Patients genotyped</li>");
  });

  it("asks the methodology's criteria one at a time, under their group and subgroup, its guidance on demand", () => {
    const html = step({}, 0);
    expect(html).toContain("Criterion 1 of 3");
    expect(html).toContain("Risk of bias · Selection");
    expect(html).toContain("Risk of selection bias (optional)");
    expect(html).toContain("Judge how the patients were chosen.");
    expect(html).not.toContain("Does the paper report a changed response?");
  });

  it("offers a not-applicable option as a choice", () => {
    expect(step(choose({}, "papr:1", "crit:bias", { value: "na" }), 0)).toMatch(
      /<input[^>]*checked=""[^>]*value="na"/,
    );
  });

  it("lets an optional criterion stay blank, and asks no reason the methodology omits", () => {
    const html = step({}, 0);
    expect(disabledSubmit(html)).toBe(false);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Next criterion<\/button>/);
    expect(html).not.toContain("Its reason");
  });

  it("requires a required reason only once an optional criterion has a value", () => {
    const optional = [{ ...ordered[0]!, criterion: { ...ordered[0]!.criterion, reason: MethodologyCriterion_Reason.Required } }];
    expect(step({}, 0, "papr:1", { criteria: optional })).not.toMatch(/<textarea[^>]*required=""/);
    expect(step(choose({}, "papr:1", "crit:bias", { value: "low" }), 0, "papr:1", { criteria: optional })).toMatch(
      /<textarea[^>]*required=""/,
    );
  });

  it("holds Next on a required criterion until it is answered and its required reason given", () => {
    const blank = step({}, 2);
    expect(disabledSubmit(blank)).toBe(true);
    expect(blank).toContain("Answer this criterion to go on.");
    expect(blank).toMatch(/<textarea[^>]*required=""/);
    const chosen = choose({}, "papr:1", "crit:own", { value: "yes" });
    expect(disabledSubmit(step(chosen, 2))).toBe(true);
    expect(disabledSubmit(step(choose(chosen, "papr:1", "crit:own", { reason: "Table 2." }), 2))).toBe(false);
  });

  it("asks the paper's last criterion last, then leads to the next paper", () => {
    const html = step(answered(["papr:1"]), 2);
    expect(html).toContain("Criterion 3 of 3");
    expect(html).toContain("Does the paper report a changed response?");
    expect(html).toContain("Next paper");
  });

  it("leads from the last paper to the overall answer", () => {
    expect(step(answered(question.paperIds), 2, "papr:2")).toContain("Answer the question overall");
  });

  it("names the criteria jump menu by the current one and its count only", () => {
    const html = step({}, 1);
    expect(html).toMatch(/<button[^>]*>Criterion 2 of 3/);
    expect(html).not.toContain("Paper 2 of 2");
  });

  it("shows the answers and no longer changes them once submitted", () => {
    const html = step(choose({}, "papr:1", "crit:bias", { value: "low" }), 0, "papr:1", { submitted: "2026-12-01T00:00:00Z" });
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
  });

  it("says when the PDF is not served", () => {
    const html = step({}, 0, "papr:1", { data: null, source: null });
    expect(html).toContain("PDF is not served yet.");
    expect(html).not.toContain('data-testid="reader"');
  });
});

const overall = (
  choices: Choices,
  grade = { grade: "", reason: "" },
  more: Partial<ComponentProps<typeof OverallStep>> = {},
) =>
  renderToStaticMarkup(
    <OverallStep
      topicId="topc:1"
      question={question}
      methodology={methodology}
      choices={choices}
      onChoose={() => {}}
      grade={grade}
      onGrade={() => {}}
      onSubmit={() => {}}
      {...more}
    />,
  );

const complete = choose(answered(question.paperIds), ACROSS, "crit:consistent", { value: "yes" });

describe("OverallStep", () => {
  it("asks the question's own criteria, under their group and subgroup", () => {
    const html = overall({});
    expect(html).toContain("Across the papers");
    expect(html).toContain("Agreement");
    expect(html).toContain("Do the papers agree?");
  });

  it("asks for the methodology's grade and its reason", () => {
    const html = overall({});
    expect(html).toContain("The evidence level");
    expect(html).toContain("Consistent results from well-designed studies.");
    expect(html).toMatch(/<textarea[^>]*id="grade-reason"[^>]*required=""/);
  });

  it("leads with a table of the member's answers, a row per paper and a column per criterion", () => {
    const html = overall(choose({}, "papr:1", "crit:bias", { value: "low" }));
    expect(html).toContain('aria-label="Your answers, paper by paper"');
    expect(html.indexOf("Your answers, paper by paper")).toBeLessThan(html.indexOf("Across the papers"));
    expect(html.indexOf("Across the papers")).toBeLessThan(html.indexOf("From all its papers"));
    expect(html).toContain("2021 Smith");
    expect(html).toContain("papr:2");
    for (const { criterion } of ordered) expect(html).toContain(criterion.label);
    // The chosen label links to its criterion, and an unanswered cell says it is open.
    expect(html).toMatch(/<a data-criterion="crit:bias">Low/);
    expect(html).toMatch(/<a data-criterion="crit:own">Open<\/a>/);
    expect(html).not.toMatch(/<input[^>]*name="papr:1:crit:own"/);
  });

  it("names what is still to give, and holds Submit until nothing is", () => {
    const html = overall({});
    expect(html).toContain(
      "Still to give: answers on 2 papers, Consistency, Evidence level, the reason for Evidence level.",
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Submit your review/);
  });

  it("submits once ready", () => {
    const onSubmit = vi.fn();
    const html = overall(complete, { grade: "strong", reason: "Three trials agree." }, { onSubmit });
    expect(html).toContain("Ready to submit.");
    click("Submit your review");
    expect(onSubmit).toHaveBeenCalled();
  });

  it("offers no Submit once submitted", () => {
    const html = overall(complete, { grade: "strong", reason: "Three trials agree." }, { submitted: "2026-12-01T00:00:00Z" });
    expect(html).not.toContain("Submit your review");
    expect(html).toContain("What comes next");
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
  });
});

/** A query client holding the walk's question and methodology. */
const served = (holders: Hold[] = [{ topicId: "topc:1", questionId: "evq:1", userId: "u1", held: true }]) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
  client.setQueryData(["user-self"], { id: "u1" });
  client.setQueryData(walkQuestionQuery("topc:1", "evq:1").queryKey, { ...question, topicId: "topc:1", category: "", holders });
  client.setQueryData(methodologyQuery("mthd:1").queryKey, methodology);
  return client;
};
const render = (client: QueryClient, page: ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={client}>{page}</QueryClientProvider>);

describe("the walk's pages", () => {
  it("opens a paper at its first open criterion", () => {
    const html = render(served(), held(<PaperStepPage paperId="papr:1" />, choose({}, "papr:1", "crit:bias", { value: "low" })));
    expect(html).toContain("Criterion 2 of 3");
    expect(html).toContain("Sample size adequate");
  });

  it("opens the criterion the address names, and the first open one when it names none the paper asks", () => {
    const answeredFirst = choose({}, "papr:1", "crit:bias", { value: "low" });
    const named = render(served(), held(<PaperStepPage paperId="papr:1" criterion="crit:bias" />, answeredFirst));
    expect(named).toContain("Criterion 1 of 3");
    const unknown = render(served(), held(<PaperStepPage paperId="papr:1" criterion="crit:nope" />, answeredFirst));
    expect(unknown).toContain("Criterion 2 of 3");
  });

  it("replaces the history entry when the menu or Next moves between criteria", () => {
    render(served(), held(<PaperStepPage paperId="papr:1" />, {}));
    seen.menus.at(-1)?.onAction?.("2");
    expect(navigate).toHaveBeenLastCalledWith({
      to: "/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId",
      params: { topicId: "topc:1", questionId: "evq:1", paperId: "papr:1" },
      search: { criterion: ordered[2]!.criterion.criterionId },
      replace: true,
    });
  });

  it("replaces the entry on Next criterion, and adds one on Next paper", () => {
    render(served(), held(<PaperStepPage paperId="papr:1" />, choose({}, "papr:1", "crit:bias", { value: "low" })));
    click("Next criterion");
    expect(navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: { criterion: "crit:own" }, replace: true }),
    );
    render(served(), held(<PaperStepPage paperId="papr:1" />, answered(question.paperIds)));
    click("Next paper");
    expect(navigate).toHaveBeenLastCalledWith(expect.not.objectContaining({ replace: true }));
  });

  it("goes to the next paper, then the overall answer, once a paper is answered", () => {
    const client = served();
    render(client, held(<PaperStepPage paperId="papr:1" />, answered(question.paperIds)));
    click("Next paper");
    expect(navigate).toHaveBeenCalledWith({
      to: "/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId",
      params: { topicId: "topc:1", questionId: "evq:1", paperId: "papr:2" },
    });

    render(client, held(<PaperStepPage paperId="papr:2" />, answered(question.paperIds)));
    click("Answer the question overall");
    expect(navigate).toHaveBeenLastCalledWith({
      to: "/topics/$topicId/topic-analysis/questions/$questionId/answer",
      params: { topicId: "topc:1", questionId: "evq:1" },
    });
  });

  it("reads the question, then its methodology, through the Client", async () => {
    api.unsigned.getQuestion.mockResolvedValue({ ...question, topicId: "topc:1", category: "", holders: [] });
    api.unsigned.getMethodology.mockResolvedValue(methodology);
    const client = new QueryClient();
    const { methodologyId } = await client.fetchQuery(walkQuestionQuery("topc:1", "evq:1"));
    await client.fetchQuery(methodologyQuery(methodologyId));
    expect(api.unsigned.getQuestion).toHaveBeenCalledWith({ topicId: "topc:1", questionId: "evq:1" });
    expect(api.unsigned.getMethodology).toHaveBeenCalledWith({ methodologyId: "mthd:1" });
  });

  it("says reviews are not available yet while the methodology's route answers unavailable", async () => {
    api.unsigned.getMethodology.mockRejectedValue(refusal(503, "unavailable"));
    const client = served();
    client.removeQueries({ queryKey: methodologyQuery("mthd:1").queryKey });
    await client.prefetchQuery(methodologyQuery("mthd:1"));
    const html = render(client, held(<PaperStepPage paperId="papr:1" />));
    expect(html).toContain("Reviews are not available yet.");
    expect(html).not.toContain("Criterion 1 of");
  });

  it("shows the overall step from the methodology", () => {
    const html = render(served(), held(<OverallStepPage />));
    expect(html).toContain("Across the papers");
    expect(html).toContain("The evidence level");
  });
});

describe("OpenWalkPage", () => {
  const opens = (choices: Choices) => render(served(), held(<OpenWalkPage />, choices));
  const walk = "/topics/topc:1/topic-analysis/questions/evq:1";

  it("opens at the first paper with a criterion open", () => {
    expect(opens({})).toContain(`data-navigate="${walk}/papers/papr:1"`);
    expect(opens(answered(["papr:1"]))).toContain(`data-navigate="${walk}/papers/papr:2"`);
  });

  it("opens at the overall answer once every paper is done", () => {
    expect(opens(answered(question.paperIds))).toContain(`data-navigate="${walk}/answer"`);
  });

  it("lands a member who has submitted on the end", () => {
    const html = render(served(), held(<OpenWalkPage />, answered(question.paperIds), "2026-12-01T00:00:00Z"));
    expect(html).toContain(`data-navigate="${walk}/answer"`);
  });

  it("opens a cover for a member who does not hold the question, with Claim", () => {
    const html = render(served([{ topicId: "topc:1", questionId: "evq:1", userId: "u2", held: true }]), held(<OpenWalkPage />));
    expect(html).not.toContain("data-navigate");
    expect(html).toContain(question.text);
    expect(html).toContain("Papers:");
    expect(html).toContain("Held by");
    expect(html).toContain("Evidence review asks 3 criteria on each of 2 papers: 6 answers.");
    expect(html).toContain("Claim</button>");
    expect(html).not.toContain("Start");
  });

  it("claims the question for the member", async () => {
    render(served([]), held(<OpenWalkPage />));
    click("Claim");
    await vi.waitFor(() =>
      expect(api.unsigned.setHold).toHaveBeenCalledWith({ topicId: "topc:1", questionId: "evq:1", held: true }),
    );
  });
});

describe("QuestionReview", () => {
  const answer = (userId: string, value: string): Answer => ({
    topicId: "topc:1",
    questionId: "evq:1",
    paperId: "papr:1",
    criterionId: "crit:bias",
    userId,
    value,
    reason: "",
    anchors: [],
  });
  const grade = (userId: string, submitted?: string): Grade => ({
    topicId: "topc:1",
    questionId: "evq:1",
    userId,
    grade: "strong",
    reason: "Three trials agree.",
    submitted,
  });
  const walk = (answers: Answer[], grades: Grade[] = [], page: ReactNode = <PaperStepPage paperId="papr:1" />) => {
    const client = served();
    client.setQueryData(answersQuery("topc:1", "evq:1", "u1").queryKey, answers);
    client.setQueryData(gradesQuery("topc:1", "evq:1", "u1").queryKey, grades);
    return render(
      client,
      <QuestionReview topicId="topc:1" questionId="evq:1">
        {page}
      </QuestionReview>,
    );
  };

  it("reads the caller's own answers and grade through the Client", async () => {
    api.unsigned.listAnswers.mockResolvedValue([]);
    api.unsigned.listGrades.mockResolvedValue([]);
    const client = new QueryClient();
    await client.fetchQuery(answersQuery("topc:1", "evq:1", "u1"));
    await client.fetchQuery(gradesQuery("topc:1", "evq:1", "u1"));
    expect(api.unsigned.listAnswers).toHaveBeenCalledWith({ topicId: "topc:1", questionId: "evq:1", userId: "u1" });
    expect(api.unsigned.listGrades).toHaveBeenCalledWith({ topicId: "topc:1", questionId: "evq:1", userId: "u1" });
  });

  it("holds the member's own answer", () => {
    expect(walk([answer("u1", "low")])).toContain("Criterion 2 of 3");
  });

  it("never lets another member's answer or grade reach the walk", () => {
    expect(walk([answer("u2", "high")])).toContain("Criterion 1 of 3");
    const html = walk([], [grade("u2", "2026-12-01T00:00:00Z")], <OverallStepPage />);
    expect(html).not.toContain("You submitted");
    expect(html).not.toMatch(/<input[^>]*checked=""[^>]*value="strong"/);
  });

  it("says a submitted review is submitted, and holds it as it is", () => {
    const html = walk([], [grade("u1", "2026-12-01T00:00:00Z")], <OverallStepPage />);
    expect(html).toContain("You submitted your review of this question");
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="strong"/);
    expect(html).not.toContain("Submit your review");
  });

  it("says reviews are not available yet while the answers' route answers unavailable", async () => {
    api.unsigned.listAnswers.mockRejectedValue(refusal(503, "unavailable"));
    api.unsigned.listGrades.mockResolvedValue([]);
    const client = served();
    await client.prefetchQuery(answersQuery("topc:1", "evq:1", "u1"));
    await client.prefetchQuery(gradesQuery("topc:1", "evq:1", "u1"));
    const html = render(
      client,
      <QuestionReview topicId="topc:1" questionId="evq:1">
        <PaperStepPage paperId="papr:1" />
      </QuestionReview>,
    );
    expect(html).toContain("Reviews are not available yet.");
    expect(html).not.toContain("Try again");
  });

  it("keeps Try again when the answers' route fails transiently", async () => {
    api.unsigned.listAnswers.mockRejectedValue(refusal(500, "internal"));
    api.unsigned.listGrades.mockResolvedValue([]);
    const client = served();
    await client.prefetchQuery(answersQuery("topc:1", "evq:1", "u1"));
    await client.prefetchQuery(gradesQuery("topc:1", "evq:1", "u1"));
    const html = render(
      client,
      <QuestionReview topicId="topc:1" questionId="evq:1">
        <PaperStepPage paperId="papr:1" />
      </QuestionReview>,
    );
    expect(html).toContain("Your answers could not be loaded.");
    expect(html).toContain("Try again");
  });
});

describe("saving", () => {
  /** Renders the walk's state and hands it out, to act on outside the render. */
  const grab = (submitted?: string) => {
    let review: ReturnType<typeof useReview> | undefined;
    const Probe = () => {
      review = useReview();
      return null;
    };
    render(served(), held(<Probe />, {}, submitted));
    return review!;
  };

  it("saves a choice through setAnswer at once", async () => {
    api.unsigned.setAnswer.mockResolvedValue({});
    grab().setChoice("papr:1", "crit:bias", { value: "na" }, true);
    await vi.waitFor(() =>
      expect(api.unsigned.setAnswer).toHaveBeenCalledWith({
        topicId: "topc:1",
        questionId: "evq:1",
        paperId: "papr:1",
        criterionId: "crit:bias",
        value: "na",
        reason: "",
        anchors: [],
      }),
    );
  });

  it("runs saves in order, so a submit never overtakes a save", async () => {
    let saved = (_: unknown) => {};
    api.unsigned.setAnswer.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    api.unsigned.setGrade.mockResolvedValue({});
    const review = grab();
    review.setChoice("papr:1", "crit:bias", { value: "low" }, true);
    review.submit();
    await vi.waitFor(() => expect(api.unsigned.setAnswer).toHaveBeenCalled());
    expect(api.unsigned.setGrade).not.toHaveBeenCalled();
    saved({});
    await vi.waitFor(() => expect(api.unsigned.setGrade).toHaveBeenCalled());
  });

  it("submits the grade through setGrade with submit set", async () => {
    api.unsigned.setGrade.mockResolvedValue({});
    const review = grab();
    review.submit();
    await vi.waitFor(() =>
      expect(api.unsigned.setGrade).toHaveBeenCalledWith({
        topicId: "topc:1",
        questionId: "evq:1",
        grade: "",
        reason: "",
        submit: true,
      }),
    );
  });

  it("saves nothing once submitted", () => {
    const review = grab("2026-12-01T00:00:00Z");
    review.setChoice("papr:1", "crit:bias", { value: "low" }, true);
    review.submit();
    expect(api.unsigned.setAnswer).not.toHaveBeenCalled();
    expect(api.unsigned.setGrade).not.toHaveBeenCalled();
  });
});
