import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useEvidenceQuestions, useSelf } = vi.hoisted(() => ({ useEvidenceQuestions: vi.fn(), useSelf: vi.fn() }));
vi.mock("../hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf }));

import { hold, question } from "@/test/questions";
import UnlessWithheld from "./UnlessWithheld";

const loaded = (data: unknown) => ({ data, error: null, isPending: false, refetch: vi.fn() });
const view = () =>
  renderToStaticMarkup(
    <UnlessWithheld topicId="t1">
      <p>the surface</p>
    </UnlessWithheld>,
  );

describe("UnlessWithheld", () => {
  beforeEach(() => useSelf.mockReturnValue(loaded({ id: "u1" })));

  it("waits on the questions", () => {
    useEvidenceQuestions.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Loading the run");
    expect(markup).not.toContain("the surface");
  });

  it("shows an error with retry, and no content, when the questions fail to read", () => {
    useEvidenceQuestions.mockReturnValue({ data: undefined, error: new Error("x"), isPending: false, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("the surface");
  });

  it("gives the reason over every open question withholding a paper, once each", () => {
    useEvidenceQuestions.mockReturnValue(
      loaded([question("q1", ["a", "b"], [hold("u1")]), question("q2", ["b"], [hold("u1")])]),
    );
    const markup = view();
    expect(markup).toContain("Question q1?");
    expect(markup).toContain("Question q2?");
    expect(markup.match(/Question q1\?/g)).toHaveLength(1);
    expect(markup).not.toContain("the surface");
  });

  it("shows its children when nothing is withheld", () => {
    useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u2")])]));
    expect(view()).toContain("the surface");
  });
});
