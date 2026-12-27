import { describe, expect, it } from "vitest";
import { findingsId } from "./findingsId";

describe("findingsId", () => {
  it("gives paper ids that differ only in an unsafe character ids of their own", () => {
    const ids = ["a/b", "a-b", "a_b", "a b", "a#b", "a_2f_b"].map(findingsId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("holds only characters an id may carry", () => {
    expect(findingsId("10.1000/x y#z")).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(findingsId("p1")).toBe("findings-p1");
  });
});
