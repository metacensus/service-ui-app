import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { useEvidenceQuestions, useSelf } = vi.hoisted(() => ({ useEvidenceQuestions: vi.fn(), useSelf: vi.fn() }));
vi.mock("@/features/analysis/hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf, useGetUserId: vi.fn() }));

vi.mock("../chat/Chat", () => ({ Chat: () => "chat surface;" }));
vi.mock("./Canvas", () => ({ default: () => "canvas surface;" }));
vi.mock("../spec/useSpec", () => ({ useSpec: () => ({ latest: undefined, content: undefined }) }));
vi.mock("../shelf/useShelf", () => ({ useShelf: () => ({ analyses: [], add: vi.fn(), select: vi.fn() }) }));
vi.mock("../proposals/useProposals", () => ({ useProposals: () => ({ block: undefined, marks: [] }) }));
vi.mock("../entry/useExplorations", () => ({ analysesQuery: () => ({ queryKey: ["a"] }) }));
vi.mock("@tanstack/react-query", async (original) => ({ ...(await original<object>()), useQuery: () => ({ data: [] }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useNavigate: () => vi.fn() }));
vi.mock("../chat/thread", () => ({ ChatThread: class { open() {} close = () => {}; known() { return () => {}; } } }));

import { hold, question } from "@/test/questions";
import Workbench from "./Workbench";

describe("the Workbench", () => {
  it("shows the reason in place of the surface while a paper is withheld", () => {
    useSelf.mockReturnValue({ data: { id: "u1" }, error: null, isPending: false });
    useEvidenceQuestions.mockReturnValue({ data: [question("q1", ["a"], [hold("u1")])], error: null, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<Workbench topicId="t1" analysisSpecId="as1" />);
    expect(markup).toContain("Hidden until every holder of");
    expect(markup).toContain("Question q1?");
    expect(markup).not.toContain("chat surface");
    expect(markup).not.toContain("canvas surface");
  });

  it("shows the surface when nothing is withheld", () => {
    useSelf.mockReturnValue({ data: { id: "u1" }, error: null, isPending: false });
    useEvidenceQuestions.mockReturnValue({ data: [], error: null, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<Workbench topicId="t1" analysisSpecId="as1" />);
    expect(markup).toContain("chat surface");
    expect(markup).toContain("canvas surface");
  });
});
