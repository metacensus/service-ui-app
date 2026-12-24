import { describe, expect, it } from "vitest";
import { askedOf } from "./focused";

/** The part of an element `askedOf` reads: a canvas element carrying `attributes`, inside the canvas. */
const marked = (attributes: Record<string, string>, text: string) => {
  const element = {
    getAttribute: (name: string) => attributes[name] ?? null,
    textContent: text,
    isContentEditable: false,
    closest: (selector: string) => (selector === "[data-wb-canvas]" || selector === "[data-wb-element]" ? element : null),
  };
  return element as unknown as Element;
};

describe("what ? asks about", () => {
  it("carries the names an element marks, with its quote", () => {
    const names = { analysisId: "an1", step: "s1", ref: "s1/estimate" };
    const target = marked({ "data-wb-element": "Pooled odds ratio", "data-wb-text": "1.80", "data-wb-about": JSON.stringify(names) }, "1.80");
    expect(askedOf(target)?.quote).toEqual({ element: "Pooled odds ratio", text: "1.80", names });
  });

  it("carries a cell's names", () => {
    const names = { cell: { rowId: "p1-0", field: "estimate" } };
    const target = marked({ "data-wb-element": "Paper, estimate", "data-wb-text": "1.8", "data-wb-about": JSON.stringify(names) }, "1.8");
    expect(askedOf(target)?.quote.names).toEqual(names);
  });

  it("carries no names for an element that marks none", () => {
    const target = marked({ "data-wb-element": "Step", "data-wb-text": "Fit" }, "Fit");
    expect(askedOf(target)?.quote).toEqual({ element: "Step", text: "Fit" });
  });
});
