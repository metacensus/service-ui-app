import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { runTerms } from "@metacensus/library-ui";

import type { FrameRead } from "../../data/api-schema";
import type { SchemaGroup } from "../../types";
import { SchemaTree } from "./SchemaTree";

const group = (name: string, depth: number): SchemaGroup => ({ name, title: name, depth, fields: [], vocabularies: [], labels: [] });
const frameOf = (groups: SchemaGroup[]): FrameRead => ({
  sha256: "sha256:a1",
  version: "v1",
  summary: { field_count: 0, top_n: 10, fields: [] },
  groups,
  forms: new Map(),
  terms: runTerms({ vocabularies: [] }),
  paperIds: [],
  entities: [],
  results: [],
});
const render = (groups: SchemaGroup[]) =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <SchemaTree frame={frameOf(groups)} paperIds={new Set()} runId="run-1" topicId="topic-1" />
    </QueryClientProvider>
  );

describe("SchemaTree", () => {
  const html = render([group("batch", 0), group("trial", 1), group("sample", 2), group("site", 0)]);

  it("lands expanded, every table shown and a line to each child", () => {
    for (const name of ["batch", "trial", "sample", "site"]) expect(html).toContain(`data-table="${name}"`);
    expect(html).toMatch(/aria-expanded="true"[^>]*data-tab="batch"/);
    expect(html).toContain('data-line="trial"');
    expect(html).toContain('data-line="sample"');
    expect(html).not.toContain("data-stub=");
  });

  it("lands with a level folded where opening it would pass the cap, a dim stub to each child it holds", () => {
    const wide = [group("root", 0), ...Array.from({ length: 4 }, (_, i) => [group(`c${i}`, 1), ...Array.from({ length: 6 }, (_, j) => group(`c${i}_${j}`, 2))]).flat()];
    const folded = render(wide);
    expect(folded).toContain('data-table="c3"');
    expect(folded).not.toContain('data-table="c0_0"');
    expect(folded).toMatch(/aria-expanded="false"[^>]*data-tab="c0"/);
    expect(folded.match(/data-stub=/g)).toHaveLength(24);
  });

  it("says when the frame holds no table", () => {
    expect(render([])).toContain("This schema has no tables.");
  });
});
