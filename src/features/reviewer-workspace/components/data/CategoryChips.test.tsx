import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CategoryList } from "@/features/reviewer-workspace/model/schemaSelect";
import { CategoryChips } from "./CategoryChips";

const list = (vocabulary: string, fields: string[], labels: string[]): CategoryList => ({
  vocabulary,
  fields,
  categories: labels.map((label) => ({ key: `${vocabulary}/${label}`, label, aliases: [], fields, id: label })),
});

const draw = (lists: CategoryList[]) =>
  renderToStaticMarkup(
    <CategoryChips
      lists={lists}
      group="item"
      allPapers={[]}
      scoped={[]}
      chosen={[]}
      colorOf={() => undefined}
      readFailed={false}
      onToggle={() => {}}
    />
  );

describe("CategoryChips", () => {
  it("heads each list by the fields holding it where a table holds two or more", () => {
    const html = draw([list("colour", ["colour", "tint"], ["Red", "Blue"]), list("shape", ["shape"], ["Disc"])]);
    expect([...html.matchAll(/<h4[^>]*>([^<]*)<\/h4>/g)].map((m) => m[1])).toEqual(["colour, tint", "shape"]);
    expect(html).toContain("Red");
    expect(html).toContain("Disc");
  });

  it("draws no heading for a table with one list", () => {
    const html = draw([list("colour", ["colour"], ["Red", "Blue"])]);
    expect(html).not.toContain("<h4");
    expect(html).toContain("Blue");
  });
});
