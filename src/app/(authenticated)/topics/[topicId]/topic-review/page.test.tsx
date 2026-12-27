import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ selection: {} as Record<string, unknown> }));
vi.mock("@/features/extraction", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/extraction")>();
  return {
    ...original,
    useRunTerms: () => ({ terms: original.UNREAD, isPending: false }),
    useRunSelection: () => held.selection,
    useRunParam: () => undefined,
    useSelectedRun: () => held.selection,
    NoRun: ({ why }: { why: string }) => `[NoRun ${why}]`,
  };
});
vi.mock("@/features/reviewer-workspace/components/NoExtraction", () => ({ default: () => "[NoExtraction]" }));
vi.mock("@/features/reviewer-workspace/components/ReviewSubNav", () => ({ default: () => null }));
const idle = { isPending: false, isError: false };
vi.mock("@/lib/routerLink", () => ({ useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }) }));
vi.mock("@tanstack/react-router", () => ({ useLocation: ({ select }: { select: (l: { searchStr: string }) => unknown }) => select({ searchStr: "" }) }));
vi.mock("@/features/reviewer-workspace/hooks/useReviewIndex", () => ({ useReviewIndex: () => ({ query: idle, index: undefined, tasks: undefined }) }));
vi.mock("@/features/reviewer-workspace/hooks/useReviewScope", () => ({ useReviewScope: () => ({ scope: undefined, loading: false, failed: false }) }));
vi.mock("@/features/reviewer-workspace/hooks/useReviewState", () => ({
  useReviewState: () => ({ judgments: [], judgmentsStatus: idle, readOnly: null, nameOf: () => "", reviewerName: null, userId: null, storageMode: "server" }),
}));
vi.mock("@/features/reviewer-workspace/hooks/useSessionValue", () => ({
  useReviewSessionFlag: () => [false, vi.fn()],
  useSessionValue: () => [{}, vi.fn()],
}));
vi.mock("@/features/reviewer-workspace/components/ReviewStorageNotice", () => ({ default: () => null }));

import TopicReview from "./page";

const settled = (data: unknown) => ({ isPending: false, data });

describe("The review landing", () => {
  it.each([
    ["unsealed", "[NoRun unsealed]"],
    ["unknown", "[NoRun unknown]"],
  ] as const)("says why no run is shown: %s", (why, words) => {
    held.selection = settled({ run: null, why });
    const html = renderToStaticMarkup(<TopicReview params={{ topicId: "t1" }} />);
    expect(html).toContain(words);
    expect(html).not.toContain("[NoExtraction]");
  });

  it.each([settled({ run: null, why: "none" }), settled(undefined)])("keeps the no-extraction state when the topic has no run", (selection) => {
    held.selection = selection;
    const html = renderToStaticMarkup(<TopicReview params={{ topicId: "t1" }} />);
    expect(html).toContain("[NoExtraction]");
    expect(html).not.toContain("[NoRun");
  });
});
