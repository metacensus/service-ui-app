import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CategoryList } from "@/features/reviewer-workspace/model/schemaSelect";
import { CategoryChips } from "./CategoryChips";

const list = (vocabulary: string, fields: string[], labels: string[]): CategoryList => ({
  vocabulary,
  fields,
  categories: labels.map((label) => ({ key: `${vocabulary}/${label}`, label, aliases: [], fields, id: label })),
});

const draw = (lists: CategoryList[], group = "item") =>
  renderToStaticMarkup(
    <CategoryChips
      lists={lists}
      group={group}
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
    expect([...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1])).toEqual(["colour, tint", "shape"]);
    expect(html).toContain("Red");
    expect(html).toContain("Disc");
  });

  it("draws no heading for a table with one list", () => {
    const html = draw([list("colour", ["colour"], ["Red", "Blue"])]);
    expect(html).not.toContain("<h2");
    expect(html).toContain("Blue");
  });

  it("labels each list's section by its heading, whatever the group and list names hold", () => {
    const html = draw([list("sample material", ["material"], ["Clay"]), list("sample grade", ["grade"], ["Low"])], "item type");
    const sections = [...html.matchAll(/<section[^>]*aria-labelledby="([^"]*)"/g)].map((m) => m[1]);
    const headings = [...html.matchAll(/<h2[^>]*id="([^"]*)"/g)].map((m) => m[1]);
    expect(sections).toHaveLength(2);
    expect(new Set(sections).size).toBe(2);
    expect(sections).toEqual(headings);
    for (const id of sections) expect(id).not.toMatch(/\s/);
  });
});
