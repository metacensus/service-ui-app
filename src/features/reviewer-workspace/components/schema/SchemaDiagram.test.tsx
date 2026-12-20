import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SchemaDiagram } from "./SchemaDiagram";
import type { SchemaExplorerModel } from "../../model/schemaView";
import type { SchemaGroup } from "../../types";

const RUN = "run-fixture";

const groups: SchemaGroup[] = [
  { name: "batch", title: "Batch", depth: 0, fields: ["material"], vocabularies: [], labels: [] },
  { name: "trial", title: "Trial", depth: 0, fields: ["phase"], vocabularies: [], labels: [] },
];

function renderDiagram(runId: string | null, diagramGroups = groups, initialGroup: string | null = null): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <SchemaDiagram
        groups={diagramGroups}
        initialGroup={initialGroup}
        model={{ fields: [{ name: "material" }] } as unknown as SchemaExplorerModel}
        runId={runId}
        topicId="topic-fixture"
      />
    </QueryClientProvider>
  );
}

describe("SchemaDiagram server render", () => {
  it("initially has a button per group of the run and no label or field buttons", () => {
    const html = renderDiagram(RUN);
    const buttons = html.match(/data-group="[^"]*"/g) ?? [];
    expect(buttons).toEqual(['data-group="batch"', 'data-group="trial"']);
    expect(html).not.toContain("data-label=");
    expect(html).not.toContain("data-field=");
  });

  it("shows each group by its title, a child indented by its depth", () => {
    const nested: SchemaGroup[] = [
      { name: "study_arm", title: "Study Arm", depth: 0, fields: [], vocabularies: [], labels: [] },
      { name: "dose", title: "Dose", depth: 1, fields: [], vocabularies: [], labels: [] },
    ];
    const html = renderDiagram(RUN, nested);
    expect(html.match(/data-group="[^"]*"/g)).toEqual(['data-group="study_arm"', 'data-group="dose"']);
    expect(html.match(/style="margin-left:\d+rem"/g)).toEqual(['style="margin-left:0rem"', 'style="margin-left:1rem"']);
    expect(html.match(/<button[^>]*data-group[^>]*>([^<]*)<\/button>/g)?.map((b) => b.replace(/<[^>]*>/g, ""))).toEqual([
      "Study Arm",
      "Dose",
    ]);
  });

  it("lists an open group's labels under a heading per vocabulary, none under Schema fields", () => {
    const held: SchemaGroup[] = [
      {
        name: "batch",
        title: "Batch",
        depth: 0,
        fields: ["material"],
        vocabularies: ["batch.material", "batch.grade"],
        labels: [{ vocabulary: "batch.material", id: "clay", label: "Clay", aliases: [], fields: ["material"] }],
      },
    ];
    const html = renderDiagram(RUN, held, "batch");
    expect(html.match(/<h3[^>]*>([^<]*)<\/h3>/g)?.map((h) => h.replace(/<[^>]*>/g, ""))).toEqual([
      "batch.material · 1 entry",
      "batch.grade · no entries",
    ]);
    expect(html.match(/data-label="[^"]*"/g)).toEqual(['data-label="batch.material:clay"']);
  });

  it("renders nothing without a run", () => {
    expect(renderDiagram(null)).toBe("");
  });
});
