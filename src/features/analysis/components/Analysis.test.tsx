import { ToastProvider } from "@metacensus/library-ui";
import { Prop_Type } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useProps, createProp, useEvidenceQuestions, isMember } = vi.hoisted(() => ({
  isMember: vi.fn(() => false),
  useProps: vi.fn(),
  createProp: vi.fn(),
  useEvidenceQuestions: vi.fn(),
}));
vi.mock("../hooks/useEvidenceQuestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useEvidenceQuestions")>()),
  useEvidenceQuestions,
  useClaimAll: () => ({ isPending: false, data: undefined, mutate: vi.fn() }),
}));
vi.mock("@/features/members", () => ({
  useTopicMembers: () => ({ members: [] }),
  memberName: (m: { id: string }) => m.id,
  isMember,
}));
vi.mock("../hooks/usePlace", async () => {
  const { INITIAL_PLACE } = await import("../model/place");
  return { usePlace: () => [INITIAL_PLACE, vi.fn()] };
});
vi.mock("../hooks/useOpenQuestion", () => ({ useOpenQuestion: () => ({ at: "", open: () => {} }), useScrollToAt: () => {} }));
vi.mock("./MyQueue", () => ({ default: () => "The queue's rows" }));
vi.mock("./AllQuestions", () => ({ default: () => "Every question" }));
vi.mock("./GuidelineStatements", () => ({ default: () => null }));
vi.mock("./Findings", () => ({ default: () => "The run's findings" }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf: () => ({ data: { id: "u1" } }) }));
vi.mock("@/hooks/useProps", () => ({ useProps }));
vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());
vi.mock("@/lib/apiClient", () => ({ apiClient: { createProp } }));

import { createQuestion } from "@/components/forms/ProposeQuestion/ProposeQuestion";
import { codedFailure } from "@/test/codedFailure";
import Analysis from "./Analysis";

const loaded = (data: unknown[]) => ({
  data,
  isPending: false,
  isError: false,
  isSuccess: true,
  refetch: vi.fn(),
});

const held = { topicId: "t1", questionId: "q1", userId: "u1", held: true };
const questions = [
  { id: "q1", topicId: "t1", methodologyId: "m1", text: "Is it stated?", category: "A", paperIds: ["p1"], holders: [held] },
  { id: "q2", topicId: "t1", methodologyId: "m1", text: "Is it blinded?", category: "A", paperIds: ["p1"], holders: [] },
];

describe("Analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEvidenceQuestions.mockReturnValue(loaded([]));
  });

  it("runs My queue, All questions, What the papers found, Guideline statements, for a holder", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue(loaded(questions));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    const at = ["My queue", "All questions", "What the papers found", "Guideline statements"].map((h) => markup.indexOf(`>${h}<`));
    expect(at[0]).toBeGreaterThan(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("leaves My queue out for a member who holds nothing", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue(loaded(questions.map((q) => ({ ...q, holders: [] }))));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).not.toContain("My queue");
    expect(markup).toContain("All questions");
  });

  it("heads the page, shows the scientific question and what the papers found", () => {
    useEvidenceQuestions.mockReturnValue(loaded(questions));
    useProps.mockReturnValue(
      loaded([
        { id: "p1", content: { type: Prop_Type.Unspecified, description: "Other prop" } },
        {
          id: "p2",
          content: { type: Prop_Type.TopicQuestion, description: "Does X reduce Y?" },
        },
      ]),
    );
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toMatch(/<h1[^>]*>Analysis<\/h1>/);
    expect(markup).toContain("Scientific question");
    expect(markup).toContain("Does X reduce Y?");
    expect(markup).not.toContain("Other prop");
    expect(markup).not.toContain("<form");
    expect(markup).toContain("The run&#x27;s findings");
  });

  it("links to the Workbench from the findings, as text, and not from the header", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue(loaded(questions));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toMatch(/<a [^>]*href="\/topics\/t1\/topic-workbench"[^>]*>Open the Workbench<\/a>/);
    expect(markup.indexOf("Open the Workbench")).toBeGreaterThan(markup.indexOf("What the papers found"));
    expect(markup).not.toMatch(/<a [^>]*mc-button/);
  });

  it("shows the question and one empty state, with no sections, while there are no evidence questions", () => {
    useProps.mockReturnValue(loaded([]));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toContain("Scientific question");
    expect(markup).toContain("No evidence questions yet.</p><div class=\"mc-view-state-body\">The members of the topic set them in its Review");
    for (const gone of ["My queue", "All questions", "What the papers found", "Guideline statements", "Open the Workbench"])
      expect(markup).not.toContain(gone);
    expect(markup).not.toContain("Open Review");
  });

  it("offers the step itself, Review, to a member", () => {
    isMember.mockReturnValueOnce(true);
    useProps.mockReturnValue(loaded([]));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toMatch(/<a [^>]*href="\/topics\/t1\/topic-review"[^>]*>Open Review<\/a>/);
  });

  it("says evidence questions are not available yet, with no Try again, when the review routes answer unavailable", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue({
      data: undefined,
      error: codedFailure("GET", "/topic/t1/question", 503, "unavailable"),
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toContain("Evidence questions are not available yet.");
    expect(markup).not.toContain("could not be loaded");
    expect(markup).not.toContain("Try again");
  });

  it("says only members see the questions, with no Try again, when the read answers 403 not_member", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue({
      data: undefined,
      error: codedFailure("GET", "/topic/t1/question", 403, "not_member"),
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup.match(/Only this topic&#x27;s members can see its evidence questions\./g)).toHaveLength(3);
    expect(markup).not.toContain("could not be loaded");
    expect(markup).not.toContain("Try again");
  });

  it("keeps Try again on a transient failure the server codes", () => {
    useProps.mockReturnValue(loaded([]));
    useEvidenceQuestions.mockReturnValue({
      data: undefined,
      error: codedFailure("GET", "/topic/t1/question", 500, "internal"),
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    });
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toContain("The evidence questions could not be loaded.");
    expect(markup).toContain("Try again");
  });

  it("shows the question form in place when there is no question", () => {
    useProps.mockReturnValue(loaded([]));
    const markup = renderToStaticMarkup(<ToastProvider><Analysis topicId="t1" /></ToastProvider>);
    expect(markup).toContain("<form");
    expect(markup).toContain("Scientific question");
    expect(markup).toContain("This topic has no scientific question yet.");
  });
});

describe("createQuestion", () => {
  it("writes the statement as the topic's question", async () => {
    createProp.mockResolvedValue({});
    await createQuestion("t1", "Does X reduce Y?");
    expect(createProp).toHaveBeenCalledWith({
      topicId: "t1",
      content: {
        topicId: "t1",
        type: Prop_Type.TopicQuestion,
        description: "Does X reduce Y?",
      },
    });
  });
});
