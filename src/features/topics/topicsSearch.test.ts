import { describe, expect, it } from "vitest";
import { topicsSearch } from "./topicsSearch";

describe("topicsSearch", () => {
  it("keeps the filter as text, a number the router parsed among them", () => {
    expect(topicsSearch({ search: "sleep" })).toEqual({ search: "sleep" });
    expect(topicsSearch({ search: 2021 })).toEqual({ search: "2021" });
  });

  it("leaves an absent or empty filter out", () => {
    expect(topicsSearch({})).toEqual({});
    expect(topicsSearch({ search: "" })).toEqual({});
    expect(topicsSearch({ search: { a: 1 } })).toEqual({});
  });
});
