import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Passage, ValueRule } from "@/features/reviewer-workspace/model/valueRules";
import { MigrationNote, placements, RulesList } from "./ValueRules";

const passage = (quote: string, key?: string): Passage => ({ quote, location: "Results", page: 0, key });
const step = (rule: string, ...passages: Passage[]): ValueRule => ({ rule, version: "1", fields: [], passages });

const read = (stated: boolean | undefined, missing: boolean, noun: string, rules: number) =>
  renderToStaticMarkup(
    <RulesList
      groups={[{ rowIndexes: [0], rules: Array.from({ length: rules }, (_, i) => step(`r${i}`)) }]}
      withoutRules={0}
      total={1}
      shared={false}
      stated={stated}
      missing={missing}
      noun={noun}
      shown={[]}
      passage={() => null}
      column={() => undefined}
    />,
  ).replace(/<[^>]+>/g, "|");

describe("the sentence above a value's rules", () => {
  it("says the paper prints a stated value and that the rules confirmed it", () => {
    expect(read(true, false, "value", 1)).toContain("The paper prints this value. The extraction confirmed it with this rule.");
    expect(read(true, false, "values", 2)).toContain("The paper prints these values. The extraction confirmed them with these rules, in this order.");
  });

  it("says the extraction applied the rules to reach a value the paper does not print", () => {
    expect(read(false, false, "value", 1)).toContain("The extraction applied this rule to reach this value.");
    expect(read(false, false, "value", 2)).toContain("The extraction applied these rules, in this order, to reach this value.");
  });

  it("claims nothing of the paper for a missing value or an unknown mode", () => {
    for (const text of [read(true, true, "value", 1), read(false, true, "value", 1), read(undefined, false, "value", 1)]) {
      expect(text).toContain("The extraction names this rule for this value.");
      expect(text).not.toMatch(/paper prints|to reach/);
    }
    expect(read(undefined, false, "values", 2)).toContain("The extraction names these rules, in this order, for these values.");
  });
});

describe("placements", () => {
  const one = (...rules: ValueRule[]) => [{ rowIndexes: [0], rules }];

  it("tells passages apart by their evidence key when two share place and words", () => {
    const [[first, second]] = placements(one(step("a", passage("same", "e1")), step("b", passage("same", "e2"))), [], false);
    expect(first).toEqual([{ kind: "new" }]);
    expect(second).toEqual([{ kind: "new" }]);
  });

  it("points a later rule at the passage shown earlier, and names a source of the page", () => {
    const p = passage("x", "e1");
    const [[a, b]] = placements(one(step("a", p), step("b", p)), [], false);
    expect(a).toEqual([{ kind: "new" }]);
    expect(b).toEqual([{ kind: "again", label: "Used the passage in step 1" }]);
    expect(placements(one(step("a", p)), [p], false)[0]![0]).toEqual([{ kind: "again", label: "Used the source above" }]);
    expect(placements(one(step("a", p)), [passage("o", "e0"), p], false)[0]![0]).toEqual([{ kind: "again", label: "Used source 2" }]);
  });

  it("shows a passage a rule names twice once, and never points it at its own step", () => {
    const p = passage("x", "e1");
    const [[a]] = placements(one(step("a", p, p)), [], false);
    expect(a).toEqual([{ kind: "new" }, null]);
  });
});

describe("a rule's columns", () => {
  const read = (fields: string[], column: (field: string) => string | undefined) =>
    renderToStaticMarkup(
      <RulesList
        groups={[{ rowIndexes: [0], rules: [{ ...step("r"), fields }] }]}
        withoutRules={0}
        total={1}
        shared={false}
        stated={false}
        missing={false}
        noun="value"
        shown={[]}
        passage={() => null}
        column={column}
      />,
    );

  it("names each column with the row's value, and a column the row lacks by its name alone", () => {
    const html = read(["n", "age_range", "arms"], (f) => ({ n: "40", age_range: "20–76" })[f]);
    expect(html).toContain("Also used: n 40 · age_range 20–76 · arms</p>");
  });

  it("adds no line for a rule naming none", () => {
    expect(read([], () => "1")).not.toContain("Also used");
  });
});

describe("MigrationNote", () => {
  it("names the version and says no passage was recorded", () => {
    const html = renderToStaticMarkup(<MigrationNote version="s002" />);
    expect(html).toContain("Set when the columns changed to s002.");
    expect(html).toContain("No passage was recorded for it.");
  });
});
