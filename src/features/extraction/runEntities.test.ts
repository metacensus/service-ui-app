import type { Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { runEntities } from "./runModel";

const field = (name: string, type = "string") => ({ name, type });
const frame = (sha256: string, ...entities: [string, ...{ name: string; type: string }[]][]) => ({
  version: sha256,
  sha256,
  entities: entities.map(([name, ...fields]) => ({ name, parent: "", key: [], fields })),
});
const run = (...frames: ReturnType<typeof frame>[]) => ({ frames }) as unknown as Run;

describe("runEntities", () => {
  it("holds an entity's fields from every frame, once by name, a later frame's over an earlier one's", () => {
    const entities = runEntities(
      run(frame("a", ["arm", field("label"), field("n", "string")]), frame("b", ["arm", field("n", "integer")], ["site", field("city")])),
    );
    expect(entities.map((e) => [e.name, e.fields.map((f) => `${f.name}:${f.type}`)])).toEqual([
      ["arm", ["label:string", "n:integer"]],
      ["site", ["city:string"]],
    ]);
  });

  it("reads a frame once by its digest", () => {
    expect(runEntities(run(frame("a", ["arm", field("n")]), frame("a", ["arm", field("n")]))).flatMap((e) => e.fields)).toHaveLength(1);
  });

  it("is empty for a run with no frame", () => {
    expect(runEntities(run())).toEqual([]);
  });
});
