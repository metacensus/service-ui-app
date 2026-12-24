import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { useEvidenceQuestions, useSelf } = vi.hoisted(() => ({ useEvidenceQuestions: vi.fn(), useSelf: vi.fn() }));
vi.mock("@/features/analysis/hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf, useGetUserId: vi.fn() }));

import { hold, question } from "@/test/questions";
import DataChat from "./DataChat";

describe("Data's chat", () => {
  it("shows the reason in place of the chat while a paper is withheld", () => {
    useSelf.mockReturnValue({ data: { id: "u1" }, error: null, isPending: false });
    useEvidenceQuestions.mockReturnValue({ data: [question("q1", ["a"], [hold("u1")])], error: null, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<DataChat topicId="t1" runId="r1" />);
    expect(markup).toContain("Hidden until every holder of");
    expect(markup).toContain("Question q1?");
    expect(markup).not.toContain("Ask about this run");
  });
});
