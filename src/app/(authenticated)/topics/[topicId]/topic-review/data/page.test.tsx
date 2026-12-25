import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ selection: {} as Record<string, unknown> }));
vi.mock("@/features/extraction", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/extraction")>()),
  useRunSelection: () => held.selection,
  useRunParam: () => undefined,
  useSelectedRun: () => held.selection,
  NoRun: ({ why }: { why: string }) => `[NoRun ${why}]`,
  RunPicker: () => "[RunPicker]",
  RunName: () => null,
}));
vi.mock("@/features/reviewer-workspace/components/NoExtraction", () => ({ default: () => "[NoExtraction]" }));
vi.mock("@/features/reviewer-workspace/components/ReviewSubNav", () => ({ default: () => null }));
vi.mock("@/features/reviewer-workspace/components/DataModeShell", () => ({ default: () => "[Shell]" }));
vi.mock("@/features/reviewer-workspace/model/dataMode", () => ({ parseDataMode: () => null, resolveDataMode: () => "table", readLastDataMode: () => null }));
vi.stubGlobal("localStorage", {});
vi.mock("@tanstack/react-router", () => ({ useLocation: ({ select }: { select: (l: { searchStr: string }) => unknown }) => select({ searchStr: "" }) }));

import Data from "./page";

const settled = (data: unknown) => ({ isPending: false, data });

describe("The data page", () => {
  it.each([
    ["unsealed", "[NoRun unsealed]"],
    ["unknown", "[NoRun unknown]"],
  ] as const)("says why no run is shown: %s", (why, words) => {
    held.selection = settled({ run: null, why });
    const html = renderToStaticMarkup(<Data params={{ topicId: "t1" }} />);
    expect(html).toContain(words);
    expect(html).toContain("[RunPicker]");
    expect(html).not.toContain("[NoExtraction]");
  });

  it.each([settled({ run: null, why: "none" }), settled(undefined)])("keeps the no-extraction state when the topic has no run", (selection) => {
    held.selection = selection;
    const html = renderToStaticMarkup(<Data params={{ topicId: "t1" }} />);
    expect(html).toContain("[NoExtraction]");
    expect(html).not.toContain("[NoRun");
  });
});
