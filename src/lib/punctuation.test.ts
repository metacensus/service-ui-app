import { describe, expect, it } from "vitest";
import { withMark } from "./punctuation";

describe("withMark", () => {
  it.each([
    ["A trial", "A trial."],
    ["A trial.", "A trial."],
    ["A trial,", "A trial."],
    ["A trial;", "A trial."],
    ["A trial:", "A trial."],
    ["Does it work?", "Does it work?"],
    ["Stop!", "Stop!"],
    ["Wait…", "Wait…"],
    ["Wait...", "Wait..."],
    ["A trial.  ", "A trial."],
  ])("closes %j with a period as %j", (title, closed) => {
    expect(withMark(title, ".")).toBe(closed);
  });

  it.each([
    ["A trial", "A trial:"],
    ["A trial.", "A trial:"],
    ["A trial,", "A trial:"],
    ["A trial;", "A trial:"],
    ["A trial:", "A trial:"],
    ["Does it work?", "Does it work?"],
    ["Stop!", "Stop!"],
    ["Wait…", "Wait…"],
    ["Wait...", "Wait..."],
    ["A trial.  ", "A trial:"],
  ])("closes %j with a colon as %j", (title, closed) => {
    expect(withMark(title, ":")).toBe(closed);
  });

  it("puts the mark after a closing quote or bracket", () => {
    expect(withMark("A \"trial\"", ".")).toBe("A \"trial\".");
    expect(withMark("A trial (2020)", ":")).toBe("A trial (2020):");
  });
});
