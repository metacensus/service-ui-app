import { ApiError, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { formatDateTime } from "@/lib/date";
import { apiClient } from "@/lib/apiClient";
import { HIT_CAP, hitKey, hitsSummary, importHit, importRun, runLine } from "./hits";
import { type HitRow, hitsQuery } from "./queries";

const publication = (id: string): Publication => ({
  id,
  identifiers: [
    { scheme: Identifier_Scheme.Doi, value: "10.1000/xyz123" },
    { scheme: Identifier_Scheme.Pmid, value: "12345678" },
  ],
  title: "Sleep",
  journal: "",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [],
});

const hit = (id: string): HitRow => ({
  publication: publication(id),
  paperId: "",
});

const writes = (
  paper: () => Promise<unknown> = () => Promise.resolve({}),
  resolve: () => Promise<Publication> = () => Promise.resolve(publication("pub-new")),
) => ({
  createPublication: vi.fn(resolve),
  createPaper: vi.fn(paper),
});

describe("importHit", () => {
  it("adds a stored publication's paper without storing it again", async () => {
    const client = writes();

    expect(await importHit("t1", hit("pub-1"), client as never)).toBe("added");
    expect(client.createPublication).not.toHaveBeenCalled();
    expect(client.createPaper).toHaveBeenCalledWith({
      topicId: "t1",
      publicationId: "pub-1",
    });
  });

  it("resolves a provider's record by its PMID first, then adds its paper", async () => {
    const client = writes();

    expect(await importHit("t1", hit(""), client as never)).toBe("added");
    expect(client.createPublication).toHaveBeenCalledWith({
      identifier: { scheme: Identifier_Scheme.Pmid, value: "12345678" },
    });
    expect(client.createPaper).toHaveBeenCalledWith({
      topicId: "t1",
      publicationId: "pub-new",
    });
  });

  it("counts a 409 on the paper as already in the topic", async () => {
    const client = writes(() =>
      Promise.reject(new ApiError("POST", "/paper", 409, "")),
    );

    expect(await importHit("t1", hit("pub-1"), client as never)).toBe(
      "already",
    );
  });

  it("fails on any other error", async () => {
    const client = writes(() =>
      Promise.reject(new ApiError("POST", "/paper", 500, "")),
    );

    await expect(
      importHit("t1", hit("pub-1"), client as never),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it.each([
    [404, "No paper with that identifier."],
    [503, "The resolver can't be reached. Try again."],
  ])("says why a %i resolved nothing, and adds no paper", async (status, reason) => {
    const client = writes(undefined, () =>
      Promise.reject(new ApiError("POST", "/publication", status, "")),
    );

    await expect(importHit("t1", hit(""), client as never)).rejects.toThrow(reason);
    expect(client.createPaper).not.toHaveBeenCalled();
  });
});

describe("hitsQuery", () => {
  it("reads a HitList: the hits with a publication, how many PubMed answered, and when it was searched", async () => {
    const searched = "2026-12-15T15:00:00Z";
    vi.spyOn(apiClient.unsigned, "listHits").mockResolvedValue({
      items: [hit("pub-1"), { paperId: "p1" }],
      searched,
    });

    const data = await hitsQuery("t1", "sleep").queryFn!({} as never);

    expect(data.rows).toEqual([hit("pub-1")]);
    expect(data.count).toBe(2);
    expect(data.searched).toBe(searched);
  });
});

describe("hitsSummary", () => {
  const searched = "2026-12-15T15:00:00Z";
  const when = `PubMed searched ${formatDateTime(searched)}`;

  it("says how many hits, how many of the topic's papers they find, and when PubMed was searched", () => {
    expect(hitsSummary({ hits: 37, answered: 37, found: 9, held: 43, searched })).toBe(`37 hits · finds 9 of the topic's 43 papers · ${when}`);
  });

  it("says at the cap that the term is too broad, and counts the papers found among the hits", () => {
    expect(HIT_CAP).toBe(100);
    expect(hitsSummary({ hits: 100, answered: 100, found: 9, held: 43, searched })).toBe(
      `100 hits, PubMed's cap: refine the term to see the rest · finds 9 of the topic's 43 papers among them · ${when}`,
    );
  });

  it("counts the rows shown as hits and reads the cap against the answer's own length", () => {
    expect(hitsSummary({ hits: 98, answered: 100, found: 0 })).toBe("98 hits, PubMed's cap: refine the term to see the rest");
    expect(hitsSummary({ hits: 3, answered: 99, found: 0 })).toBe("3 hits");
  });

  it("is under the cap at 99 hits", () => {
    expect(hitsSummary({ hits: 99, answered: 99, found: 0, held: 43 })).toBe("99 hits · finds 0 of the topic's 43 papers");
  });

  it.each([[0], [undefined]])("leaves out the papers found when the topic holds %s", (held) => {
    expect(hitsSummary({ hits: 37, answered: 37, found: 0, held, searched })).toBe(`37 hits · ${when}`);
    expect(hitsSummary({ hits: 100, answered: 100, found: 0, held })).toBe("100 hits, PubMed's cap: refine the term to see the rest");
  });

  it("omits the search time when the answer has none, and names one hit and one paper in the singular", () => {
    expect(hitsSummary({ hits: 1, answered: 1, found: 1, held: 1 })).toBe("1 hit · finds 1 of the topic's 1 paper");
    expect(hitsSummary({ hits: 0, answered: 0, found: 0 })).toBe("0 hits");
  });
});

describe("importRun", () => {
  /** Three hits, each found by an identifier of its own. */
  const hits = [1, 2, 3].map((n) => {
    const found = hit(`pub-${n}`);
    return { ...found, publication: { ...found.publication, identifiers: [{ scheme: Identifier_Scheme.Pmid, value: String(n) }] } };
  });
  const taken = (outcomes: (Error | "added" | "already")[]) => {
    let next = 0;
    return writes(async () => {
      const outcome = outcomes[next++];
      if (outcome === "already") throw new ApiError("POST", "/paper", 409, "");
      if (outcome instanceof Error) throw outcome;
      return {};
    });
  };

  it("counts what the topic took and held, and leaves nothing to try again", async () => {
    const reported = vi.fn();

    const { progress, left } = await importRun("t1", hits, reported, taken(["added", "already", "added"]) as never);

    expect(progress).toMatchObject({ done: 3, of: 3, added: 2, already: 1, failed: 0 });
    expect(left).toEqual([]);
    expect(reported).toHaveBeenLastCalledWith(progress);
  });

  it("keeps the first failure's words and the failed papers, and goes on", async () => {
    const { progress, left } = await importRun(
      "t1",
      hits,
      () => {},
      taken([new ApiError("POST", "/paper", 500, "first"), "added", new ApiError("POST", "/paper", 503, "")]) as never
    );

    expect(progress).toMatchObject({ done: 3, added: 1, failed: 2 });
    expect(progress.error).toBe("The paper was not saved. Check your details and try again.");
    expect(left).toEqual([hitKey(hits[0]), hitKey(hits[2])]);
  });
});

describe("importRun's failure words", () => {
  const hit1 = hit("pub-1");

  it("says the topic refused the paper", async () => {
    const client = writes(async () => {
      throw new ApiError("POST", "/paper", 500, "");
    });

    const { progress } = await importRun("t1", [hit1], () => {}, client as never);

    expect(progress.error).toBe("The paper was not saved. Check your details and try again.");
  });

  it("says why the publication did not resolve, and adds no paper", async () => {
    const client = writes(
      async () => ({}),
      () => Promise.reject(new ApiError("POST", "/publication", 404, ""))
    );

    const { progress } = await importRun("t1", [{ ...hit1, publication: { ...hit1.publication, id: "" } }], () => {}, client as never);

    expect(client.createPaper).not.toHaveBeenCalled();
    expect(progress.error).toBe("The paper was not saved. No paper with that identifier.");
  });
});

describe("runLine", () => {
  const progress = { done: 0, of: 3, added: 0, already: 0, failed: 0 };

  it("names the paper being added while the run goes", () => {
    expect(runLine({ ...progress, done: 1, added: 1 })).toBe("Adding 2 of 3…");
  });

  it("says a finished run took every paper", () => {
    expect(runLine({ ...progress, done: 3, added: 3 })).toBe("3 of 3 done.");
  });

  it("says what the topic took, what it held and what it did not, with the first failure", () => {
    expect(runLine({ ...progress, done: 3, added: 1, already: 1, failed: 1, error: "The paper was not saved." })).toBe(
      "1 added, 1 already in the topic, 1 not added. The paper was not saved.",
    );
  });
});
