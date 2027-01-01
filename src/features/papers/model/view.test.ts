import { describe, expect, it } from "vitest";
import { papersSearch, viewShown } from "./view";

describe("papersSearch", () => {
  it.each([
    ["search", "search"],
    ["papers", "papers"],
    ["other", undefined],
    [undefined, undefined],
    [1, undefined],
  ])("reads view %j as %j", (view, expected) => {
    expect(papersSearch({ view })).toEqual({ view: expected });
  });
});

describe("viewShown", () => {
  it("opens a member on the search when the topic has no papers, and on its papers otherwise", () => {
    expect(viewShown(undefined, true, 0, false)).toBe("search");
    expect(viewShown(undefined, true, 43, false)).toBe("papers");
  });

  it("takes the address's view either way", () => {
    expect(viewShown("search", true, 43, false)).toBe("search");
    expect(viewShown("papers", true, 0, false)).toBe("papers");
    expect(viewShown("search", true, undefined, false)).toBe("search");
  });

  it("gives a non-member the papers alone, whatever the address names", () => {
    expect(viewShown("search", false, 0, false)).toBe("papers");
    expect(viewShown(undefined, false, 0, false)).toBe("papers");
  });

  it("waits for what it needs, and shows the papers when their read failed", () => {
    expect(viewShown(undefined, undefined, 0, false)).toBeUndefined();
    expect(viewShown(undefined, true, undefined, false)).toBeUndefined();
    expect(viewShown(undefined, true, undefined, true)).toBe("papers");
  });
});
