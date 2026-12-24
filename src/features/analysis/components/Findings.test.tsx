import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useFindings, useEvidenceQuestions, useSelf } = vi.hoisted(() => ({
  useFindings: vi.fn(),
  useEvidenceQuestions: vi.fn(),
  useSelf: vi.fn(),
}));
vi.mock("../hooks/useFindings", () => ({ useFindings }));
vi.mock("../hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf }));
vi.mock("@/features/pdf-reader", () => ({}));
vi.mock("./Effects", () => ({
  default: ({ papers }: { papers: { paperId: string }[] }) => `Effects over ${papers.map((p) => p.paperId).join(",")};`,
}));
vi.mock("@/features/papers", () => ({ PaperLink: ({ paperId }: { paperId: string }) => paperId }));

import { codedFailure } from "@/test/codedFailure";
import { runLabel } from "@/features/extraction";
import { hold, question } from "@/test/questions";
import Findings from "./Findings";

const loaded = (data: unknown) => ({ data, error: null, isPending: false, refetch: vi.fn() });
const found = {
  data: {
    run: { name: "run-1", recorded: "2026-01-01T00:00:00Z" },
    papers: ["a", "b"].map((paperId) => ({ paperId, name: paperId, title: paperId, result: { rows: [] }, publicationFileId: "" })),
    agreed: {},
  },
  error: undefined,
  isPending: false,
  refetch: vi.fn(),
};

beforeEach(() => {
  useEvidenceQuestions.mockReturnValue(loaded([]));
  useSelf.mockReturnValue(loaded({ id: "u1" }));
});

const failed = (error: unknown) => ({ data: undefined, error, isPending: false, refetch: vi.fn() });

describe("Findings", () => {
  it.each([
    [503, "unavailable", "Run results are not available yet."],
    [501, "unimplemented", "Run results are not available yet."],
    [403, "not_member", "Only this topic&#x27;s members can see its run results."],
  ])("shows a %i %s as a notice, with no Try again", (status, code, words) => {
    useFindings.mockReturnValue(failed(codedFailure("GET", "/topic/t1/run", status, code)));
    const markup = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(markup).toContain(words);
    expect(markup).not.toContain("Try again");
  });

  it("keeps Try again on a transient failure", () => {
    useFindings.mockReturnValue(failed(codedFailure("GET", "/topic/t1/run", 500, "internal")));
    expect(renderToStaticMarkup(<Findings topicId="t1" />)).toContain("Try again");
  });

  it("shows its empty state for a topic with no finished run", () => {
    useFindings.mockReturnValue({ data: null, error: undefined, isPending: false, refetch: vi.fn() });
    expect(renderToStaticMarkup(<Findings topicId="t1" />)).toContain(
      "Results across the papers appear here once a run over them finishes.",
    );
  });

  it("labels a run with no recorded time by its name alone", () => {
    const run = { name: "synthetic-workshop", recorded: undefined };
    useFindings.mockReturnValue({ data: { run, papers: [], agreed: [] }, error: undefined, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(markup).toContain(runLabel(run));
    expect(markup).not.toContain("Invalid Date");
  });

  describe("before every holder of a question has submitted", () => {
    const view = () => renderToStaticMarkup(<Findings topicId="t1" />);

    it("hides a holder's open question's paper, says why, and leaves it out of the effects", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u1"), hold("u2", "2026-01-01T00:00:00Z")])]));
      const markup = view();
      expect(markup).toContain("1 paper is hidden from the effects.");
      expect(markup).toContain("Hidden until every holder of");
      expect(markup).toContain("Question q1?");
      expect(markup).toContain("Effects over b;");
      expect(markup).not.toContain("Show its findings");
    });

    it("shows every paper once every holder has submitted", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(
        loaded([question("q1", ["a"], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", "2026-01-02T00:00:00Z")])]),
      );
      const markup = view();
      expect(markup).not.toContain("hidden");
      expect(markup).toContain("Effects over a,b;");
    });

    it("shows every paper to a member who holds nothing", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u2")])]));
      expect(view()).toContain("Effects over a,b;");
    });

    it("waits on the questions, and shows an error with retry when they fail to read", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
      expect(view()).not.toContain("Effects over");
      useEvidenceQuestions.mockReturnValue({ data: undefined, error: new Error("x"), isPending: false, refetch: vi.fn() });
      const markup = view();
      expect(markup).toContain("Try again");
      expect(markup).not.toContain("Effects over");
    });
  });
});
