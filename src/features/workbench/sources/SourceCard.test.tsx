import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ResultView } from "../result/Result";
import { PASSAGE, sourcedFixture } from "./fixtures";
import { termsOf } from "@/features/extraction";
import { sourceOf, type SourceContext } from "./model";
import { SourceCard } from "./SourceCard";

const fixture = sourcedFixture();
const context: SourceContext = { analysis: fixture.analyses[0], run: fixture.runs[0], terms: termsOf(fixture.runs[0], fixture.vocabularies), results: new Map(fixture.results.map((r) => [r.paperId, r])) };

vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), (id) => `Paper ${id}`),
);

const name = (paperId: string) => `Paper ${paperId}`;
const card = (reference: string) =>
  renderToStaticMarkup(<SourceCard source={sourceOf(reference, context)!} name={name} onOpenPassage={vi.fn()} onExplain={vi.fn()} />);

describe("the source popover", () => {
  it("says a study's value, how it was obtained and where it was printed, then offers its passage and an explanation", () => {
    const html = card("s0/estimate/p1");
    expect(html).toContain("Odds ratio · Paper p1");
    expect(html).toContain("1.80 (95% CI 1.10 to 2.90)");
    expect(html).toContain("Rebuilt by step s0 from the row&#x27;s estimate");
    expect(html).toContain(PASSAGE);
    expect(html).toContain("Table 2, Row 1, odds ratio");
    expect(html.indexOf("Open passage")).toBeLessThan(html.indexOf("Explain this"));
  });

  it("says a pooled value is printed nowhere, and offers only an explanation", () => {
    const html = card("s1/estimate");
    expect(html).toContain("No paper prints it: the runner computed it from the studies.");
    expect(html).not.toContain("Open passage");
    expect(html).toContain("Explain this");
  });
});

describe("a value that only rests on passages", () => {
  const rest = sourceOf("s0/estimate/p1", context)!.printed[0]!;
  const rests = { label: "Odds ratio", value: "1.80", how: "Rebuilt by step s0", printed: [], rests: [rest], sought: ["1.80"] };
  const html = (source: Parameters<typeof SourceCard>[0]["source"]) => renderToStaticMarkup(<SourceCard source={source} name={name} onOpenPassage={vi.fn()} onExplain={vi.fn()} />);

  it("says no paper prints it, draws what it rests on, and still opens the first passage", () => {
    const out = html(rests);
    expect(out).toContain("No paper prints it.");
    expect(out).not.toContain("the runner computed it");
    expect(out).toContain("What the value rests on");
    expect(out).toContain(PASSAGE);
    expect(out).toContain("Open passage");
  });

  it("says the runner computed a value with neither", () => {
    expect(html({ ...rests, rests: [], sought: [] })).toContain("No paper prints it: the runner computed it from the studies.");
  });
});

describe("the result's sourced values", () => {
  const sourced = renderToStaticMarkup(
    <ResultView
      analysis={fixture.analyses[0]}
      number={1}
      revision={fixture.specs[0]}
      member="Ada"
      topicId="t1"
      name={name}
      source={({ reference, children }) => <span data-ref={reference}>{children}</span>}
    />,
  );

  it("draw the headline, the narrative and each study's printed values in the forest plot through the slot", () => {
    expect(sourced).toContain('data-ref="s1/estimate"><span class="flex flex-col gap-1" aria-label="Odds ratio 1.80, 95% CI 1.30 to 2.40"');
    expect(sourced).toContain('<span data-ref="s0/estimate/p1">1.80</span> (<span data-ref="s0/estimate/p1">1.10–2.90</span>)');
    expect(sourced).toContain('<span data-ref="s1/weight/p1">0.41</span>');
    expect(sourced).toContain('<span data-ref="s1/estimate">1.80</span> (<span data-ref="s1/estimate">1.30–2.40</span>)');
    expect(sourced).toContain('times those of non-carriers (95% CI <span data-ref="s1/ci95_lower">1.30</span>');
  });

  it("draw a value the receipt lacks as a dash, outside the slot", () => {
    const analysis = fixture.analyses[0]!;
    const lacking = { ...analysis, receipt: { ...analysis.receipt!, values: analysis.receipt!.values.filter((v) => v.ref !== "s1/i_squared") } };
    const html = renderToStaticMarkup(
      <ResultView analysis={lacking} number={1} revision={fixture.specs[0]} member="Ada" topicId="t1" name={name} source={({ reference, children }) => <span data-ref={reference}>{children}</span>} />,
    );
    expect(sourced).toContain('data-ref="s1/i_squared"');
    expect(html).not.toContain('data-ref="s1/i_squared"');
    expect(html).toContain('data-ref="s1/tau_squared"');
  });

  it("are drawn as their words without a slot", () => {
    const plain = renderToStaticMarkup(<ResultView analysis={fixture.analyses[0]} number={1} revision={fixture.specs[0]} member="Ada" topicId="t1" name={name} />);
    expect(plain).not.toContain("data-ref");
    expect(plain).toContain("1.80 (1.10–2.90)");
  });
});
