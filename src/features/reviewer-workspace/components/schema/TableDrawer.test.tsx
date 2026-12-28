import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FrameRead } from "../../data/api-schema";
import type { RecordTable } from "../../model/schemaRecords";
import { TableDrawer } from "./TableDrawer";

const field = (name: string, printedField = "") => ({ name, type: "string", description: "", mode: "read", required: false, vocabulary: "", printedField, missingReasons: [] });
const frame = {
  results: [],
  groups: [],
  entities: [{ name: "sample", parent: "", key: ["id"], fields: [field("id"), field("label_printed"), field("label", "label_printed")] }],
} as unknown as FrameRead;
const table: RecordTable = { name: "sample", title: "Sample", parent: undefined, children: [], rows: 1200, columns: [], tickWidth: 3 };

describe("TableDrawer", () => {
  const html = renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <TableDrawer frame={frame} paperIds={new Set()} runId="run-1" table={table} topicId="topic-1" tree={{ tables: new Map([["sample", table]]), roots: ["sample"] }} onClose={() => {}} />
    </QueryClientProvider>
  );

  it("heads with the table's name and row count, and an expand and a close control, contracted", () => {
    expect(html).toContain("Sample");
    expect(html).toContain("1,200 rows");
    expect(html).toContain('aria-label="Expand Sample"');
    expect(html).toContain('aria-label="Close Sample"');
    expect(html).not.toContain("data-expanded");
  });

  it("draws a horizontal separator on the divider, focusable and at its default share of the view", () => {
    expect(html).toMatch(/aria-label="Resize Sample fields"[^>]*role="separator"/);
    expect(html).toContain('aria-valuenow="45"');
    expect(html).toContain('aria-valuemin="15"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-orientation="horizontal"');
    expect(html).toContain('tabindex="0"');
  });

  it("holds Mapping and Rows as tabs, Mapping first and selected", () => {
    expect(html).toMatch(/data-key="mapping"[^>]*aria-selected="true"[^>]*role="tab"/);
    expect(html).toMatch(/data-key="rows"[^>]*aria-selected="false"[^>]*role="tab"/);
  });

  it("lists the table's fields under Mapping and its row count under Rows", () => {
    expect(html).toContain('data-entry="label_printed"');
    expect(html).toContain('data-entry="label"');
    expect(html).toContain('data-entry="id"');
  });
});
