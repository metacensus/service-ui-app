// @vitest-environment jsdom
import type { Question } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ buildLocation: ({ to }: { to: string }) => ({ href: to }), navigate: vi.fn() }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/features/papers", () => ({ PaperLink: ({ paperId }: { paperId: string }) => <a href="/">{paperId}</a> }));

const mutate = vi.fn();
vi.mock("../hooks/useEvidenceQuestions", async (original) => ({
  ...(await original<typeof import("../hooks/useEvidenceQuestions")>()),
  useClaimAll: () => ({ isPending: false, data: undefined, mutate, reset: () => {} }),
}));

import { INITIAL_PLACE, type AnalysisPlace } from "../model/place";
import AllQuestions from "./AllQuestions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no ResizeObserver, which DataTable reads to size its columns.
beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  mutate.mockReset();
});

const question = (id: string, category: string): Question => ({
  topicId: "t1",
  methodologyId: "m1",
  id,
  text: `Is ${id} stated?`,
  category,
  paperIds: [],
  holders: [],
});
const questions = [question("q1", "Alpha"), question("q2", "Beta"), question("q3", "Alpha")];

const mount = (place: AnalysisPlace) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <AllQuestions topicId="t1" questions={questions} people={[]} userId="u1" place={place} onPlace={() => Promise.resolve()} />
      </QueryClientProvider>,
    ),
  );
  return [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Claim 2"));
};

describe("Claim all shown outside the table", () => {
  it.each(["status", "person"] as const)("in By %s, counts and claims only what the address passes", (view) => {
    const button = mount({ ...INITIAL_PLACE, view, category: ["Alpha"] });
    expect(button?.textContent).toBe("Claim 2 questions");
    act(() => button!.click());
    expect(mutate).toHaveBeenCalledWith(["q1", "q3"]);
  });
});

describe("Claim all shown in the table's toolbar", () => {
  it("in By category, counts and claims what the table's facets pass", () => {
    const button = mount({ ...INITIAL_PLACE, view: "category", category: ["Alpha"] });
    expect(button?.textContent).toBe("Claim 2 questions that match");
    act(() => button!.click());
    expect(mutate).toHaveBeenCalledWith(["q1", "q3"]);
  });
});
