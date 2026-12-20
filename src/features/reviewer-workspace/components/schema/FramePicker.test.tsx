import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FrameRead } from "../../data/api-schema";
vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { FramePicker } from "./FramePicker";

const frame = (version: string, sha256: string, paperIds: string[]): FrameRead => ({
  sha256,
  version,
  summary: { sha256, version, field_count: 0, top_n: 10, fields: [] },
  groups: [],
  forms: new Map(),
  paperIds,
});

const render = (frames: FrameRead[], selected: string) =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <FramePicker frames={frames} selected={selected} topicId="t1" onSelect={() => undefined} />
    </QueryClientProvider>
  );

describe("FramePicker", () => {
  const a = frame("s001", "sha256:11fa67f9aa", ["p1"]);
  const b = frame("s002", "sha256:3f9a1c7e55", ["p2", "p3"]);

  it("offers each schema by label, digest and paper count, the shown one checked", () => {
    const html = render([a, b], b.sha256);
    expect(html).toContain("s001 · 11fa67f9 · 1");
    expect(html).toContain("s002 · 3f9a1c7e · 2");
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toContain("2 papers");
  });

  it("shows a lone schema as a line, with no choice", () => {
    const html = render([a], a.sha256);
    expect(html).toContain("s001 · 11fa67f9");
    expect(html).not.toContain('type="radio"');
    expect(html).toContain("1 paper");
  });
});
