import { AnalysisFilter_Operator, type AnalysisFilter } from "@metacensus/library-api";
import { beforeAll, describe, expect, it } from "vitest";
import { unlistedFixture } from "./unlistedFixtures";
import { dataOf, type RunData } from "./model";
import { filterOf, ruleText, setStance, stancesOf, type Stances } from "./stance";

const { In, NotIn } = AnalysisFilter_Operator;
const stances = (entries: [string, "is" | "isNot"][]): Stances => new Map(entries);
const filter = (field: string, operator: AnalysisFilter_Operator, values: string[]): AnalysisFilter => ({ field, operator, values, acts: [] });

let data: RunData;
beforeAll(() => {
  const fixture = unlistedFixture();
  data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
});

describe("the filter a set of stances saves", () => {
  it("is In the is values when any is set", () => {
    expect(filterOf("setting", stances([["inpatient", "is"]]))).toEqual(filter("setting", In, ["inpatient"]));
  });

  it("is NotIn the is not values when only is not is set", () => {
    expect(filterOf("setting", stances([["inpatient", "isNot"]]))).toEqual(filter("setting", NotIn, ["inpatient"]));
  });

  it("is nothing when no value is set", () => {
    expect(filterOf("setting", stances([]))).toBeUndefined();
  });

  it("ignores the is not values beside an is one", () => {
    expect(filterOf("setting", stances([["inpatient", "isNot"], ["outpatient", "is"]]))).toEqual(filter("setting", In, ["outpatient"]));
  });

  it("reads back through stancesOf", () => {
    for (const saved of [filter("setting", In, ["inpatient", "outpatient"]), filter("setting", NotIn, ["inpatient"])]) expect(filterOf("setting", stancesOf(saved))).toEqual(saved);
    expect(stancesOf(undefined).size).toBe(0);
    expect([...stancesOf(filter("setting", AnalysisFilter_Operator.Unspecified, ["inpatient"])).values()]).toEqual(["isNot"]);
  });
});

describe("setting a stance", () => {
  it("sets, changes and clears a value", () => {
    const one = setStance(data, "setting", stances([]), "inpatient", "is");
    expect([...one]).toEqual([["inpatient", "is"]]);
    expect([...setStance(data, "setting", one, "inpatient", "isNot")]).toEqual([["inpatient", "isNot"]]);
    expect(setStance(data, "setting", one, "inpatient", undefined).size).toBe(0);
  });

  it("drops each value the API refuses when it sets a current one, and clears a refused one alone", () => {
    const held = stances([["ward", "is"], ["outpatient", "isNot"]]);
    expect([...setStance(data, "setting", held, "inpatient", "is")]).toEqual([["outpatient", "isNot"], ["inpatient", "is"]]);
    expect([...setStance(data, "setting", held, "ward", undefined)]).toEqual([["outpatient", "isNot"]]);
  });
});

describe("the rule in words", () => {
  it("says what an is only, an is not only and both filters do", () => {
    expect(ruleText(["Apple", "Pear"], [])).toBe("Keeps rows where the value is Apple, Pear.");
    expect(ruleText([], ["Plum"])).toBe("Leaves out rows where the value is Plum.");
    expect(ruleText(["Apple", "Pear"], ["Plum"])).toBe("Keeps rows where the value is Apple, Pear. Plum is ignored while any value is set to is.");
    expect(ruleText([], [])).toBe("");
  });
});
