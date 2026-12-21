import { describe, expect, it } from "vitest";
import { counted, plural } from "./text";

describe("plural and counted", () => {
  it("use the singular for exactly 1 and the plural for every other number, 0 included", () => {
    expect([0, 1, 2].map((n) => plural(n, "paper", "papers"))).toEqual(["papers", "paper", "papers"]);
    expect([0, 1, 2].map((n) => counted(n, "member", "members"))).toEqual(["0 members", "1 member", "2 members"]);
  });
});
