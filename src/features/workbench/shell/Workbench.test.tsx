import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { useEvidenceQuestions, useSelf } = vi.hoisted(() => ({ useEvidenceQuestions: vi.fn(), useSelf: vi.fn() }));
vi.mock("@/features/analysis/hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf, useGetUserId: vi.fn() }));

import { hold, question } from "@/test/questions";
import Workbench from "./Workbench";

describe("the Workbench", () => {
  it("shows the reason in place of the surface while a paper is withheld", () => {
    useSelf.mockReturnValue({ data: { id: "u1" }, error: null, isPending: false });
    useEvidenceQuestions.mockReturnValue({ data: [question("q1", ["a"], [hold("u1")])], error: null, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<Workbench topicId="t1" runId="r1" />);
    expect(markup).toContain("Hidden until every holder of");
    expect(markup).toContain("Question q1?");
    expect(markup).not.toContain("Canvas");
  });
});
