import { renderToStaticMarkup } from "react-dom/server";
import { titled } from "../fake/paperLink";
import { AnalysisSpec_Part as Part } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { compareFixture, TITLES } from "../compare/fixtures";
import { FixtureBuilder, TWO_ESTIMATES_PLAN } from "../fake/fixtures";
import { between, changeWords, historyRows, type Numbered } from "./history";
import { draftRevision, shelfTabs, ShelfView, type ShelfViewProps } from "./Shelf";
import { DRAFT } from "./useShelf";

const fixture = compareFixture();
const revisionOf = (n: number) => fixture.specs.find((s) => s.revision === n)!;
const revision = (analysis: { specRevision: number }) => revisionOf(analysis.specRevision);
const name = titled(TITLES);

const markup = (over: Partial<ShelfViewProps>) =>
  renderToStaticMarkup(
    <ShelfView
      tabs={shelfTabs(fixture.analyses, revision)}
      selected="c3"
      onSelect={vi.fn()}
      draft={undefined}
      ticked={[]}
      onTicked={vi.fn()}
      most={2}
      onCompare={vi.fn()}
      onAllResults={vi.fn()}
      {...over}
    />,
  );

const checkbox = (html: string, label: string) => html.match(new RegExp(`<label class="([^"]*)"><input([^>]*)><span><span class="sr-only">${label}</span>`));

describe("the shelf's tabs", () => {
  it("name each result's number and model over its headline, a not-poolable one with its own marker", () => {
    const tabs = shelfTabs(fixture.analyses, revision);
    expect(tabs.map((t) => [t.title, t.model, t.value, t.notPoolable])).toEqual([
      ["Result 1", "Random effects (REML)", "OR 1.80 (1.30–2.40)", false],
      ["Result 2", "Fixed effect", "OR 1.80 (1.30–2.40)", false],
      ["Result 3", "Fixed effect", "Not poolable", true],
    ]);
    expect(markup({})).toContain(">Result 1 · Random effects (REML)<");
    expect(markup({}).match(/data-marker="not-poolable"/g)).toHaveLength(1);
  });

  it("keep a tab's title whole and put \"+1 more\" on a line of its own, beneath the headline", () => {
    const two = new FixtureBuilder().spec("s").analysis("t", "s", "TwoEstimates").build();
    const tabs = shelfTabs(two.analyses, () => ({ ...two.specs[0]!, plan: TWO_ESTIMATES_PLAN }));
    expect(tabs.map((t) => [t.title, t.model, t.value, t.more])).toEqual([["Result 1", undefined, "OR 1.80 (1.30–2.40)", "+1 more"]]);
    const html = markup({ tabs, selected: "t" });
    expect(html).toContain('<span class="w-full">+1 more</span>');
    expect(html).toContain("flex shrink-0 flex-wrap");
    expect(html).toMatch(/<span class="w-full shrink-0 [^"]*break-words">Result 1<\/span>/);
    expect(html).not.toContain("truncate");
    expect(markup({}).match(/\+\d+ more/g)).toBeNull();
  });

  it("show each tab's checkbox only on hover or focus, unless it is ticked, and keep the tab in view marked", () => {
    const html = markup({ ticked: ["c1"] });
    expect(checkbox(html, "Compare Result 1")?.[1]).toContain("opacity-100");
    expect(checkbox(html, "Compare Result 2")?.[1]).toContain("opacity-0 hover:opacity-100 focus-within:opacity-100");
    expect(html).toMatch(/aria-selected="true"[^>]*>.*?Result 3/);
  });

  it("tick no more than can be compared, nor a result still running or failed", () => {
    const running = new FixtureBuilder().spec("s").analysis("r", "s", "Running").analysis("f", "s", "Failed").build();
    const html = markup({ tabs: shelfTabs(running.analyses) });
    expect(checkbox(html, "Compare Result 1")?.[2]).toContain("disabled");
    expect(checkbox(html, "Compare Result 2")?.[2]).toContain("disabled");
    const full = markup({ ticked: ["c1", "c2"] });
    expect(checkbox(full, "Compare Result 3")?.[2]).toContain("disabled");
    expect(checkbox(markup({ ticked: ["c1", "c2"], most: 3 }), "Compare Result 3")?.[2]).not.toContain("disabled");
  });

  it("press Compare only with two ticked, and open All results with their count", () => {
    expect(markup({ ticked: ["c1"] })).toMatch(/<button[^>]*disabled[^>]*>Compare<\/button>/);
    expect(markup({ ticked: ["c1", "c2"] })).not.toMatch(/<button[^>]*disabled[^>]*>Compare<\/button>/);
    expect(markup({})).toContain("All results (3)");
  });

  it("frame the Results section as a card, its Compare and All results beside the title and the open result beneath the tabs", () => {
    const html = markup({ children: <p>The open result</p> });
    expect(html).toMatch(/<section[^>]*rounded-lg border[^>]*><h2[^>]*>Results<\/h2><div[^>]*absolute[^>]*><div[^>]*><button[^>]*>Compare<\/button>.*All results \(3\)/);
    expect(html.indexOf("role=\"tablist\"")).toBeLessThan(html.indexOf("The open result"));
    expect(html.indexOf("The open result")).toBeGreaterThan(html.indexOf("All results (3)"));
  });

  it("hold a Draft tab for a revision not yet run", () => {
    expect(markup({})).not.toContain("Draft");
    const html = markup({ draft: 3, selected: DRAFT });
    expect(html).toMatch(/aria-selected="true"[^>]*>.*?Draft.*?rev 3 · not run/);
  });

  it("name the latest revision as the draft only until a run of it starts", () => {
    const ran = fixture.analyses.map((a) => a.specRevision);
    const latest = Math.max(...ran);
    expect(draftRevision(latest + 1, fixture.analyses)).toBe(latest + 1);
    expect(draftRevision(latest, fixture.analyses)).toBeUndefined();
    expect(draftRevision(latest + 1, [])).toBeUndefined();
  });
});

describe("what differs between revisions", () => {
  it("is what specChanges reckons from both, and nothing for the same one", () => {
    expect(between(revisionOf(1), revisionOf(2))).toEqual([
      { part: Part.Exclusion, key: "paper-3", kind: "Added" },
      { part: Part.Step, key: "s1", kind: "Changed" },
    ]);
    expect(between(revisionOf(1), revisionOf(3))).toEqual([
      { part: Part.Question, key: "", kind: "Changed" },
      { part: Part.Exclusion, key: "paper-3", kind: "Added" },
      { part: Part.Step, key: "s1", kind: "Changed" },
    ]);
    expect(between(revisionOf(2), revisionOf(2))).toEqual([]);
    expect(between(revisionOf(1), undefined)).toBeUndefined();
  });

  it("reads as one sentence, each paper by its title", () => {
    expect(changeWords(between(revisionOf(1), revisionOf(2))!, name)).toBe("Added the exclusion of A second report of one cohort; changed step s1.");
    expect(changeWords([], name)).toBe("Nothing differs.");
  });
});

describe("all results", () => {
  it("hold a row per result: what changed from the one before, its headline, k, I², who ran it and when", () => {
    const numbered: Numbered[] = fixture.analyses.map((analysis, i) => ({ analysis, number: i + 1, revision: revision(analysis) }));
    const rows = historyRows(numbered, name, (id) => ({ label: `Member ${id}`, name: `Name ${id}` }), (iso) => iso.slice(0, 10));
    expect(rows.map(({ number, changed, headline, k, iSquared, by, byName, when }) => [number, changed, headline, k, iSquared, by, byName, when])).toEqual([
      ["1", "First result", "OR 1.80 (1.30–2.40)", "3", "12.50%", "Member u1", "Name u1", "2026-03-02"],
      ["2", "Added the exclusion of A second report of one cohort; changed step s1.", "OR 1.80 (1.30–2.40)", "2", "12.50%", "Member u1", "Name u1", "2026-03-03"],
      ["3", "Nothing differs.", "Not poolable", "—", "—", "Member u1", "Name u1", "2026-03-04"],
    ]);
  });

  it("give no one estimate's k or I² as a result of several's", () => {
    const two = new FixtureBuilder().spec("s").analysis("t", "s", "TwoEstimates").build();
    const [row] = historyRows([{ analysis: two.analyses[0]!, number: 1, revision: { ...two.specs[0]!, plan: TWO_ESTIMATES_PLAN } }], name, (id) => ({ label: id, name: id }), (iso) => iso);
    expect([row!.headline, row!.k, row!.iSquared]).toEqual(["OR 1.80 (1.30–2.40) +1 more", "—", "—"]);
  });
});
