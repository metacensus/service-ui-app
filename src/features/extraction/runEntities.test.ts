import type { Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { runEntities } from "./runModel";

const field = (name: string, type = "string") => ({ name, type });
type Entity = { name: string; parent: string; key: string[]; fields: { name: string; type: string }[] };
const entity = (name: string, ...fields: Entity["fields"]): Entity => ({ name, parent: "", key: [], fields });
const frame = (sha256: string, ...entities: Entity[]) => ({ version: sha256, sha256, entities });
const run = (...frames: ReturnType<typeof frame>[]) => ({ frames }) as unknown as Run;

describe("runEntities", () => {
  it("holds an entity's fields from every frame, once by name, a later frame's over an earlier one's", () => {
    const entities = runEntities(
      run(frame("a", entity("crate", field("tag"), field("count", "string"))), frame("b", entity("crate", field("count", "integer")), entity("jar", field("shade")))),
    );
    expect(entities.map((e) => [e.name, e.fields.map((f) => `${f.name}:${f.type}`)])).toEqual([
      ["crate", ["tag:string", "count:integer"]],
      ["jar", ["shade:string"]],
    ]);
  });

  it("places a re-seen entity at its latest frame, with that frame's parent and key, keeping a field the frame drops", () => {
    const found = run(
      frame("a", { ...entity("crate", field("first")), key: ["serial"] }, entity("jar", field("shade"))),
      frame("b", { ...entity("crate", field("second")), parent: "jar", key: ["tag"] }),
    );
    const entities = runEntities(found);
    expect(entities.map((e) => e.name)).toEqual(["jar", "crate"]);
    expect(entities[1]).toMatchObject({ parent: "jar", key: ["tag"] });
    expect(entities[1]!.fields.map((f) => f.name)).toEqual(["first", "second"]);
  });

  it("reads a frame once by its digest", () => {
    expect(runEntities(run(frame("a", entity("crate", field("count"))), frame("a", entity("crate", field("count"))))).flatMap((e) => e.fields)).toHaveLength(1);
  });

  it("is empty for a run with no frame", () => {
    expect(runEntities(run())).toEqual([]);
  });
});
