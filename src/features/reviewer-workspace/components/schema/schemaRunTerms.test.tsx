import { runTerms } from "@metacensus/library-ui";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", () => ({ apiClient: {}, is4xx: () => false }));

import { schemaFramesOf } from "../../data/api-schema";
import { columnsOf } from "../../model/schemaColumns";
import { recordTreeOf } from "../../model/schemaRecords";
import { MappingTab } from "./MappingTab";
import { RowPanel } from "./RowPanel";
import { SchemaTree } from "./SchemaTree";

const field = (name: string, over: object = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", missingReasons: [], ...over });
const run = {
  id: "r1",
  engine: { version: "9.9.9" },
  frames: [
    {
      version: "v1",
      sha256: "sha256:a",
      entities: [
        {
          name: "colour_batch",
          parent: "",
          key: ["colour_batch_id"],
          fields: [
            field("colour_batch_id"),
            field("colour_batch_tint_printed"),
            field("colour_batch_tint", { mode: "read", vocabulary: "colour", printedField: "colour_batch_tint_printed" }),
          ],
        },
      ],
    },
  ],
};
const vocabulary = {
  name: "colour",
  entries: [{ id: "red", label: "Red" }],
  retired: [
    { oldId: "crimson", reason: "duplicate", replacedBy: "red" },
    { oldId: "scarlet", reason: "duplicate", replacedBy: "" },
  ],
};
const term = (id: string) => ({ kind: "Term", text: "", number: "", flag: false, missing: "", term: { vocabulary: "colour", id, printed: "" } });
const termRows = ["crimson", "scarlet", "red"].map((id, i) => ({
  entity: "colour_batch",
  key: `k${i}`,
  parentKey: "",
  cells: [
    { field: "colour_batch_tint_printed", values: [{ kind: "Text", text: `wording ${i}`, number: "", flag: false, missing: "" }] },
    { field: "colour_batch_tint", values: [term(id)] },
  ],
}));
const gapRow = { entity: "colour_batch", key: "k3", parentKey: "", cells: [{ field: "colour_batch_tint", values: [{ kind: "Missing", text: "", number: "", flag: false, missing: "not_reported" }] }] };
const rows = [...termRows, gapRow];
const results = [{ id: "x", paperId: "p1", schemaVersion: "v1", rows }];
const { frames } = schemaFramesOf(run as never, [], results as never, [vocabulary] as never, runTerms({ vocabularies: [vocabulary], engineVersion: "9.9.9" }));
const frame = frames[0]!;
const papers = new Set(["p1"]);
const rawWords = ["crimson", "scarlet", "not_reported", "colour_batch", "tint_printed"];
const readable = (html: string) => [html.replace(/<[^>]*>/g, " "), ...(html.match(/(?:aria-label|title)="[^"]*"/g) ?? [])].join(" ");

describe("a run's terms on the Schema page", () => {
  it("the tree names an entity in a member's words", () => {
    const html = readable(renderToString(<SchemaTree frame={frame} paperIds={papers} />));
    expect(html).toContain("colour batch");
    for (const word of rawWords) expect(html).not.toContain(word);
  });

  it("the mapping reads fields and values, a retired id included, without a raw id", () => {
    const table = recordTreeOf(frame, papers).tables.get("colour_batch")!;
    const html = readable(renderToString(<MappingTab frame={frame} paperIds={papers} table={table} />));
    expect(html).toContain("Red");
    for (const word of rawWords) expect(html).not.toContain(word);
  });

  it("the row panel reads a retired id by its replacement and a retired id with none without its id", () => {
    const columns = columnsOf(frame.entities, frame.results, papers).get("colour_batch")!;
    const shown = rows.map((row, i) => readable(renderToString(<RowPanel columns={columns} number={i + 1} row={row as never} terms={frame.terms} />)));
    expect(shown[0]).toContain("Red");
    expect(shown[3]).toContain("Not reported");
    for (const html of shown) for (const word of rawWords) expect(html).not.toContain(word);
  });
});
