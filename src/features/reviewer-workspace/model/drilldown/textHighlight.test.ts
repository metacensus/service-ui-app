import { describe, expect, it } from "vitest";
import type { Row } from "../../types";
import { hasTextHighlight } from "../highlight";
import { buildPaperTree, isPopulated, type TreeNode } from "./groupedFindings";
import { clickableResultFields } from "./highlightOrder";
import {
  hiddenResultFields,
  hideUnhighlightedValues,
  RESULT_VALUE_FIELDS,
} from "./textHighlight";

const rect = { x: 0.1, y: 0.4, w: 0.5, h: 0.01 };
const source = (over: Record<string, unknown> = {}) => ({
  quote: "q",
  location: "tables/table_1.md",
  resolution: "exact",
  highlight: [{ page: 3, rects: [rect] }],
  ...over,
});
const pageOnly = () => source({ resolution: "page_only", highlight: [{ page: 3, rects: [] }] });

function rowWith(
  fields: Record<string, unknown>,
  provenance: Record<string, { sources: unknown[] }>,
  identity: Record<string, unknown> = {}
): Row {
  return { row_index: 0, identity, fields, provenance: provenance as Row["provenance"] };
}

describe("hasTextHighlight", () => {
  it("an exact source with rects has a highlight", () => {
    expect(hasTextHighlight(source())).toBe(true);
  });

  it("a page_only source with empty rects has none", () => {
    expect(hasTextHighlight(pageOnly())).toBe(false);
  });

  it("rects on an entry without a numeric page do not count", () => {
    expect(hasTextHighlight(source({ highlight: [{ rects: [rect] }] }))).toBe(false);
    expect(hasTextHighlight(source({ highlight: [{ page: null, rects: [rect] }] }))).toBe(false);
    expect(hasTextHighlight(source({ highlight: [{ page: "3", rects: [rect] }] }))).toBe(false);
  });

  it("table_region and figure_region sources with rects have a highlight", () => {
    expect(hasTextHighlight(source({ resolution: "table_region" }))).toBe(true);
    expect(hasTextHighlight(source({ resolution: "figure_region" }))).toBe(true);
  });

  it("a missing, null or empty highlight has none", () => {
    expect(hasTextHighlight(source({ highlight: undefined }))).toBe(false);
    expect(hasTextHighlight(source({ highlight: null }))).toBe(false);
    expect(hasTextHighlight(source({ highlight: [] }))).toBe(false);
    expect(hasTextHighlight(null)).toBe(false);
    expect(hasTextHighlight(undefined)).toBe(false);
  });

  it("any one entry with a page and rects is enough", () => {
    expect(hasTextHighlight(source({ highlight: [{ page: 2, rects: [] }, { page: 3, rects: [rect] }] }))).toBe(true);
  });

  it("reads only highlight geometry: resolution does not decide", () => {
    expect(hasTextHighlight(source({ resolution: "page_only" }))).toBe(true);
    expect(hasTextHighlight(source({ resolution: "exact", highlight: [{ page: 3, rects: [] }] }))).toBe(false);
  });
});

describe("hideUnhighlightedValues", () => {
  it("keeps a mixed value, its highlighted sources first and each group in order", () => {
    const a = pageOnly();
    const b = source({ quote: "b" });
    const c = pageOnly();
    const d = source({ resolution: "table_region", quote: "d" });
    const sources = [a, b, c, d];
    const row = rowWith({ effect_size: 1.2 }, { effect_size: { sources } });
    const [shown] = hideUnhighlightedValues([row]);
    expect(shown.fields.effect_size).toBe(1.2);
    const after = shown.provenance.effect_size.sources as unknown[];
    expect(after).toHaveLength(4);
    [b, d, a, c].forEach((expected, index) => expect(after[index]).toBe(expected));
    expect(sources).toEqual([a, b, c, d]);
    expect(row.provenance.effect_size.sources).toBe(sources);
  });

  it("returns the row itself when its highlighted sources already come first", () => {
    const row = rowWith({ effect_size: 1.2 }, { effect_size: { sources: [source(), pageOnly()] } });
    expect(hideUnhighlightedValues([row])[0]).toBe(row);
  });

  it("reorders only result fields' sources", () => {
    const outcomeSources = [pageOnly(), source()];
    const row = rowWith(
      { effect_size: 1.2, outcome_raw: "nausea" },
      { effect_size: { sources: [pageOnly(), source()] }, outcome_raw: { sources: outcomeSources } }
    );
    const [shown] = hideUnhighlightedValues([row]);
    expect(hasTextHighlight(shown.provenance.effect_size.sources[0])).toBe(true);
    expect(shown.provenance.outcome_raw.sources).toBe(outcomeSources);
  });

  it("hides a finding whose only result values have no highlighted source", () => {
    const row = rowWith(
      { effect_size: 6.1, p_value: 0.007, outcome_raw: "diarrhoea" },
      { effect_size: { sources: [pageOnly()] }, p_value: { sources: [pageOnly(), pageOnly()] } }
    );
    expect(hideUnhighlightedValues([row])).toEqual([]);
  });

  it("hides a value with no sources at all", () => {
    const row = rowWith({ effect_size: 2, n_total: 82 }, { n_total: { sources: [source()] } });
    const [shown] = hideUnhighlightedValues([row]);
    expect(clickableResultFields(shown)).toEqual(["n_total"]);
  });

  it("hides only the unhighlighted values, from fields, identity and provenance", () => {
    const row = rowWith(
      { effect_size: 1.66, n_total: 82 },
      {
        effect_size: { sources: [pageOnly()] },
        p_value: { sources: [pageOnly()] },
        n_total: { sources: [source()] },
      },
      { p_value: 0.04 }
    );
    const [shown] = hideUnhighlightedValues([row]);
    expect(clickableResultFields(shown)).toEqual(["n_total"]);
    expect("effect_size" in shown.fields).toBe(false);
    expect("p_value" in shown.identity).toBe(false);
    expect(Object.keys(shown.provenance)).toEqual(["n_total"]);
    expect(shown.fields.n_total).toBe(82);
  });

  it("hides a finding whose effect is hidden even when its CI is highlighted", () => {
    const row = rowWith(
      { effect_size: 1.5, effect_size_ci_lower: 1.1, effect_size_ci_upper: 2 },
      {
        effect_size: { sources: [pageOnly()] },
        effect_size_ci_lower: { sources: [source()] },
        effect_size_ci_upper: { sources: [source()] },
      }
    );
    expect(hideUnhighlightedValues([row])).toEqual([]);
  });

  it("keeps a result-less finding unchanged", () => {
    const row = rowWith({ outcome_raw: "x", effect_size: "" }, { outcome_raw: { sources: [pageOnly()] } });
    const [shown] = hideUnhighlightedValues([row]);
    expect(shown).toBe(row);
  });

  it("leaves non-result fields alone, highlighted or not", () => {
    const row = rowWith(
      { effect_size: 1.2, outcome_raw: "nausea", pmid: "1" },
      { effect_size: { sources: [source()] }, outcome_raw: { sources: [pageOnly()] }, pmid: { sources: [] } }
    );
    const [shown] = hideUnhighlightedValues([row]);
    expect(shown).toBe(row);
    expect(shown.fields.outcome_raw).toBe("nausea");
  });

  it("never mutates the input rows", () => {
    const row = rowWith(
      { effect_size: 1.66, n_total: 82 },
      { effect_size: { sources: [pageOnly()] }, n_total: { sources: [source()] } },
      { effect_size: 1.66 }
    );
    const before = JSON.stringify(row);
    const [shown] = hideUnhighlightedValues([row]);
    expect(JSON.stringify(row)).toBe(before);
    expect(shown).not.toBe(row);
    expect(shown.fields).not.toBe(row.fields);
    expect(shown.provenance).not.toBe(row.provenance);
  });

  it("hides an unhighlighted printed estimate, highlighted-first sorts a kept one", () => {
    const hiddenPrinted = rowWith(
      { effect_size: 1.2, effect_estimate_as_printed_raw: "1.2 (0.3-3.3)" },
      { effect_size: { sources: [source()] }, effect_estimate_as_printed_raw: { sources: [pageOnly()] } }
    );
    const [shown] = hideUnhighlightedValues([hiddenPrinted]);
    expect("effect_estimate_as_printed_raw" in shown.fields).toBe(false);
    expect("effect_estimate_as_printed_raw" in shown.provenance).toBe(false);
    expect(shown.fields.effect_size).toBe(1.2);

    const b = source({ quote: "b" });
    const keptPrinted = rowWith(
      { effect_size: 1.2, effect_estimate_as_printed_raw: "1.2" },
      { effect_size: { sources: [source()] }, effect_estimate_as_printed_raw: { sources: [pageOnly(), b] } }
    );
    const [kept] = hideUnhighlightedValues([keptPrinted]);
    expect(kept.fields.effect_estimate_as_printed_raw).toBe("1.2");
    expect(kept.provenance.effect_estimate_as_printed_raw.sources[0]).toBe(b);
  });

  it("the printed estimate never decides whether a finding shows", () => {
    const resultLess = rowWith(
      { outcome_raw: "x", effect_estimate_as_printed_raw: "1.66-fold" },
      { effect_estimate_as_printed_raw: { sources: [pageOnly()] } }
    );
    const [kept] = hideUnhighlightedValues([resultLess]);
    expect(kept.fields.outcome_raw).toBe("x");
    expect("effect_estimate_as_printed_raw" in kept.fields).toBe(false);

    const onlyPrintedHighlighted = rowWith(
      { effect_size: 1.66, effect_estimate_as_printed_raw: "1.66-fold" },
      { effect_size: { sources: [pageOnly()] }, effect_estimate_as_printed_raw: { sources: [source()] } }
    );
    expect(hideUnhighlightedValues([onlyPrintedHighlighted])).toEqual([]);
  });

  it("keeps the order of the shown findings", () => {
    const keep = (index: number) => ({ ...rowWith({ n_total: 1 }, { n_total: { sources: [source()] } }), row_index: index });
    const drop = (index: number) => ({ ...rowWith({ n_total: 1 }, { n_total: { sources: [pageOnly()] } }), row_index: index });
    expect(hideUnhighlightedValues([keep(3), drop(1), keep(2), drop(0)]).map((row) => row.row_index)).toEqual([3, 2]);
  });
});

describe("hiddenResultFields", () => {
  it("lists populated result fields and the printed estimate without a highlighted source, in field order", () => {
    const row = rowWith(
      { effect_estimate_as_printed_raw: "1.66-fold", effect_size: 1.66, n_total: 82, outcome_raw: "x" },
      {
        effect_size: { sources: [pageOnly()] },
        n_total: { sources: [source()] },
        effect_estimate_as_printed_raw: { sources: [pageOnly()] },
        outcome_raw: { sources: [pageOnly()] },
      },
      { p_value: 0.04 }
    );
    expect(hiddenResultFields(row)).toEqual(["effect_size", "p_value", "effect_estimate_as_printed_raw"]);
  });

  it("is empty for a fully highlighted or a result-less finding", () => {
    expect(hiddenResultFields(rowWith({ effect_size: 1 }, { effect_size: { sources: [pageOnly(), source()] } }))).toEqual([]);
    expect(hiddenResultFields(rowWith({ outcome_raw: "x" }, { outcome_raw: { sources: [pageOnly()] } }))).toEqual([]);
  });
});
