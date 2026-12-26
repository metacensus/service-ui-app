import { ResultEvidence_Kind, Value_Kind, type Result } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { runTerms } from "@metacensus/library-ui";
import { cellSubject, runEvidence as evidenceIn } from "./runModel";

const runEvidence = (args: Omit<Parameters<typeof evidenceIn>[0], "terms">) => evidenceIn({ ...args, terms: runTerms({}) });

const cell = (field: string, evidenceKeys: string[], derivations: unknown[] = []) =>
  ({ field, values: [{ kind: Value_Kind.Number, text: "", number: "24", flag: false, missing: "" }], evidenceKeys, derivations }) as unknown as Result["rows"][number]["cells"][number];

const result: Result = {
  id: "res",
  topicId: "t",
  runId: "r",
  paperId: "p",
  schemaVersion: "s1",
  evidence: ["e1", "e2", "e3"].map((key) => ({ key, kind: ResultEvidence_Kind.Quote, ref: "", at: "Results", text: `Passage ${key}.` })),
  rows: [
    {
      entity: "finding",
      key: "f1",
      parentKey: "",
      cells: [cell("n", ["e1"], [{ rule: "total_from_arms", version: "1", evidenceKeys: ["e1", "e2"] }]), cell("m", [], [{ rule: "r", version: "", evidenceKeys: ["e3"] }])],
    },
  ],
};

describe("runEvidence's cells", () => {
  const { links } = runEvidence({ paperId: "p", title: "A trial", name: "2021 Trial", result });

  it("link to the passages of their rules as to their own, each place once", () => {
    expect(links.filter((l) => l.subject === cellSubject("f1", "n")).map((l) => l.place)).toEqual(["e1", "e2"]);
  });

  it("link a value only rules made to the passages of its rules", () => {
    expect(links.filter((l) => l.subject === cellSubject("f1", "m")).map((l) => l.place)).toEqual(["e3"]);
  });
});
