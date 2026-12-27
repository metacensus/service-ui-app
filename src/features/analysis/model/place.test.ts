import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { analysisQuery, analysisSearch, walkSearch, decodeList, encodeList, INITIAL_PLACE, parsePlace, patchedSearch, placeSearch, type AnalysisPlace } from "./place";

const through = (place: AnalysisPlace) => {
  const address = defaultStringifySearch(placeSearch(place));
  return parsePlace(analysisSearch(defaultParseSearch(address)));
};

const place = (patch: Partial<AnalysisPlace>): AnalysisPlace => ({ ...INITIAL_PLACE, ...patch });

describe("the place in the address", () => {
  it.each([
    ["a name with a comma", place({ category: ["Alpha, beta", "Gamma"] })],
    ["a name with a percent sign", place({ category: ["50% gamma"] })],
    ["a name with both", place({ category: ["50%, 2C", "%2C"] })],
    ["a number as the filter", place({ q: "2021" })],
    ["true as the filter", place({ q: "true" })],
    ["a filter with spaces and a symbol", place({ q: "a b&c=d" })],
    ["page 4", place({ page: 3 })],
    ["an ascending sort", place({ sort: { column: "papers", direction: "ascending" } })],
    ["a descending sort", place({ sort: { column: "text", direction: "descending" } })],
    ["states", place({ state: ["unclaimed", "answered"] })],
    ["the view", place({ view: "person" })],
    ["open, at and found", place({ open: ["q1", "q,2"], at: "q7", found: ["p1", "p2"] })],
  ])("round-trips %s through the router's own parser", (_, p) => {
    expect(through(p)).toEqual(p);
  });

  it("serializes the default place to an empty address", () => {
    expect(placeSearch(INITIAL_PLACE)).toEqual({});
    expect(defaultStringifySearch({})).toBe("");
  });

  it("escapes a list's items so a comma and a percent sign survive", () => {
    expect(encodeList(["Alpha, beta", "50%"])).toBe("Alpha%2C beta,50%25");
    expect(decodeList("Alpha%2C beta,50%25")).toEqual(["Alpha, beta", "50%"]);
    expect(decodeList("a,,b,a")).toEqual(["a", "b"]);
  });

  it("reads what a stray address holds as the default", () => {
    const read = (raw: Record<string, unknown>) => parsePlace(analysisSearch(raw));
    expect(read({ view: "nope" }).view).toBe("category");
    expect(read({ sort: "papers:sideways" }).sort).toBeUndefined();
    expect(read({ sort: "papers" }).sort).toBeUndefined();
    for (const page of [0, -1, "x", 2.5]) expect(read({ page }).page).toBe(0);
    expect(read({ state: "held,bogus,held" }).state).toEqual(["held"]);
    expect(read({ q: 2021 }).q).toBe("2021");
    expect(read({ q: { a: 1 } }).q).toBe("");
  });

  it("passes Effects' keys through unchanged", () => {
    const raw = { entity: "e1", estimate: "mean", lower: "lo", upper: "hi", scale: "log" };
    expect(analysisSearch(raw)).toEqual(raw);
  });

  it("patches the address it is given, so two patches compose and Effects' keys stay", () => {
    const prev = { q: "old", page: 3, entity: "e1", sort: "papers:desc" };
    const next = patchedSearch(patchedSearch(prev, { q: "a" }), { page: 0 });
    expect(next).toEqual({ q: "a", entity: "e1", sort: "papers:desc" });
  });

  it("keeps the run the address names through the route and through a patch", () => {
    const search = analysisSearch({ run: "r2", q: "x" });
    expect(search.run).toBe("r2");
    expect(patchedSearch(search, { q: "" })).toEqual({ run: "r2" });
  });
});

describe("analysisQuery", () => {
  it("writes the place's non-default keys, and nothing for the initial place", () => {
    expect(analysisQuery({ state: ["unclaimed"] })).toBe("?state=unclaimed");
    expect(analysisQuery({})).toBe("");
  });
});

describe("the walk's criterion in the address", () => {
  it("keeps a criterion id, and drops an empty or non-text value", () => {
    expect(walkSearch({ criterion: "crit:bias" })).toEqual({ criterion: "crit:bias" });
    expect(walkSearch({ criterion: "" })).toEqual({});
    expect(walkSearch({ criterion: { id: 1 } })).toEqual({});
    expect(walkSearch({})).toEqual({});
  });
});
