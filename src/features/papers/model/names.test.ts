import { describe, expect, it } from "vitest";
import type { PaperRow } from "../data/papers";
import { byPaperName, paperOf, publicationsOf } from "./names";

const row = (id: string, recorded?: string): PaperRow =>
  ({
    id,
    recorded,
    publicationId: `pub:${id}`,
    publication: {
      id: `pub:${id}`,
      title: `Title ${id}`,
      published: { year: "2023", month: "", day: "", season: "", medlineDate: "" },
      authors: [],
      identifiers: [],
    },
  }) as unknown as PaperRow;

describe("publicationsOf", () => {
  it("orders by when the topic recorded each paper, then by id", () => {
    const rows = [row("papr:3", "2024-02-01"), row("papr:2", "2024-01-01"), row("papr:1", "2024-01-01")];
    expect(publicationsOf(rows).map((publication) => publication.id)).toEqual([
      "pub:papr:1",
      "pub:papr:2",
      "pub:papr:3",
    ]);
  });

  it("breaks a tie on recorded by the id's number", () => {
    const rows = [row("papr:10", "2024-01-01"), row("papr:2", "2024-01-01")];
    expect(publicationsOf(rows).map((publication) => publication.id)).toEqual(["pub:papr:2", "pub:papr:10"]);
  });

  it("leaves the rows as they were", () => {
    const rows = [row("papr:2"), row("papr:1")];
    publicationsOf(rows);
    expect(rows.map((r) => r.id)).toEqual(["papr:2", "papr:1"]);
  });
});

describe("paperOf", () => {
  it("answers a paper id with its publication", () => {
    expect(paperOf([row("papr:1")], "papr:1").id).toBe("pub:papr:1");
  });

  it("answers an unknown id with a stand-in titled by the id, so two never read alike", () => {
    expect(paperOf([row("papr:1")], "papr:9")).toEqual({
      id: "papr:9",
      published: "",
      authors: [],
      title: "papr:9",
    });
  });
});

describe("byPaperName", () => {
  it("orders by name with numbers in order, then by id", () => {
    const papers = [
      { id: "p3", name: "2023 Smith 10" },
      { id: "p2", name: "2023 Smith 2" },
      { id: "p10", name: "2023 Jones" },
      { id: "p9", name: "2023 Jones" },
    ];
    expect([...papers].sort(byPaperName).map((paper) => paper.id)).toEqual(["p9", "p10", "p2", "p3"]);
  });
});
