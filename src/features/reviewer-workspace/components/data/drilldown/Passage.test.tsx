import { ResultEvidence_Kind } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { passageFrom } from "@/features/reviewer-workspace/model/valueRules";
import { SourceCard } from "./Passage";

const card = (kind: ResultEvidence_Kind, ref: string, at: string, text: string, total = 1) =>
  renderToStaticMarkup(
    <SourceCard
      source={passageFrom({ key: "e1", kind, ref, at, text })}
      index={0}
      total={total}
      active={false}
      onSelect={() => undefined}
    />,
  ).replace(/<[^>]+>/g, "|");

describe("a source card", () => {
  it("reads a table by its ref and place, with no quote and no page", () => {
    const read = card(ResultEvidence_Kind.Table, "2", "Results", "");
    expect(read).toContain("Table 2, Results");
    expect(read).not.toContain("No quote recorded");
    expect(read).not.toMatch(/page/i);
  });

  it("shows a figure's text where it has some", () => {
    expect(card(ResultEvidence_Kind.Figure, "1", "Results", "Survival curves")).toContain("“Survival curves”");
  });

  it("reads a quote by its words, then its section", () => {
    const read = card(ResultEvidence_Kind.Quote, "", "Methods", "Two equal arms.", 2);
    expect(read).toContain("“Two equal arms.”");
    expect(read).toContain("Source 1 of 2 · Methods");
    expect(read).not.toMatch(/page/i);
  });
});
