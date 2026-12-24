import type { Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { newDraft } from "./useSpec";

const frame = (version: string, names: string[]) => ({
  version,
  sha256: version,
  entities: [{ name: "arm", parent: "", key: [], fields: names.map((name) => ({ name, type: "integer" })) }],
});

describe("newDraft", () => {
  it("starts from the latest schema version with the counts an earlier frame offers", () => {
    const run = { id: "r1", frames: [frame("s1", ["events", "total"]), frame("s2", ["label"])] } as unknown as Run;
    const draft = newDraft(run, undefined);
    expect(draft?.selection?.schemaVersion).toBe("s2");
    expect(draft?.selection?.counts).toEqual({ events: "events", total: "total" });
  });

  it("is undefined for a run with no schema", () => {
    expect(newDraft({ id: "r1", frames: [] } as unknown as Run, undefined)).toBeUndefined();
  });
});
