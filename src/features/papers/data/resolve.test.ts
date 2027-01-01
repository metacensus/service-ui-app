import { ApiError, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { parseEntries } from "../model/identifiers";
import { resolveAll } from "./resolve";

const publication = (id: string, pmid: string): Publication => ({
  id,
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: pmid }],
  title: "Sleep",
  journal: "",
  published: undefined,
  abstract: "",
  authors: [],
});

/** A client that resolves each value it knows, as its publication, and refuses the rest with a 404. */
const client = (known: Record<string, Publication>) => ({
  createPublication: vi.fn(async ({ identifier }: { identifier: { value: string } }) => {
    const found = known[identifier.value];
    if (!found) throw new ApiError("POST", "/publication", 404, "");
    return found;
  }),
});

describe("resolveAll", () => {
  it("stops before the next entry once its signal aborts", async () => {
    const abort = new AbortController();
    const writes = client({ "111": publication("pub-1", "111"), "222": publication("pub-2", "222") });
    writes.createPublication.mockImplementationOnce(async () => {
      abort.abort();
      return publication("pub-1", "111");
    });

    await expect(resolveAll(parseEntries("111 222"), () => {}, writes as never, abort.signal)).rejects.toThrow();

    expect(writes.createPublication).toHaveBeenCalledTimes(1);
  });

  it("resolves each entry through createPublication, in order, and reports each one done", async () => {
    const writes = client({ "111": publication("pub-1", "111"), "222": publication("pub-2", "222") });
    const report = vi.fn();

    const resolved = await resolveAll(parseEntries("111, 222"), report, writes as never);

    expect(resolved.map(({ entry, publication: found }) => [entry, found?.id])).toEqual([
      ["111", "pub-1"],
      ["222", "pub-2"],
    ]);
    expect(writes.createPublication).toHaveBeenNthCalledWith(1, { identifier: { scheme: Identifier_Scheme.Unspecified, value: "111" } });
    expect(report.mock.calls).toEqual([[1], [2]]);
  });

  it("gives an entry that resolves to nothing its reason, and goes on", async () => {
    const writes = client({ "222": publication("pub-2", "222") });

    const resolved = await resolveAll(parseEntries("111 222"), () => {}, writes as never);

    expect(resolved[0]).toEqual({ entry: "111", error: "No paper with that identifier." });
    expect(resolved[1].publication?.id).toBe("pub-2");
  });

  it("names an entry that is no DOI or PMID without asking the server", async () => {
    const writes = client({ "222": publication("pub-2", "222") });

    const resolved = await resolveAll(parseEntries("12ab 222"), () => {}, writes as never);

    expect(resolved[0]).toEqual({ entry: "12ab", error: "12ab is not a DOI, a PMID or a PMCID." });
    expect(writes.createPublication).toHaveBeenCalledTimes(1);
  });

  it("lists a paper once when two entries resolve to it", async () => {
    const same = publication("pub-1", "111");
    const writes = client({ "111": same, "10.1000/xyz": same });

    const resolved = await resolveAll(parseEntries("111 10.1000/xyz"), () => {}, writes as never);

    expect(resolved[0].publication).toBe(same);
    expect(resolved[1]).toEqual({ entry: "10.1000/xyz", error: "The same paper as 111." });
  });

  it("says a lookup that could not reach the resolver failed, when the server gave no reason", async () => {
    const writes = { createPublication: vi.fn().mockRejectedValue(new Error("offline")) };

    const [resolved] = await resolveAll(parseEntries("111"), () => {}, writes as never);

    expect(resolved.error).toBe("The lookup failed. Try again.");
  });
});
