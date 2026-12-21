import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { titled } from "../fake/paperLink";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisMeasure_Kind } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { usersQuery } from "@/features/members/queries";
import Compare, { CompareView } from "./Compare";
import { shelfOf } from "../shelf/fixtures";
import { FixtureBuilder, TWO_ESTIMATES_PLAN } from "../fake/fixtures";
import { compareFixture, TITLES } from "./fixtures";
import { columnOf, rowsIn, shared, type Side } from "./model";

const fixture = compareFixture();
const name = titled(TITLES);
const sides: Side[] = fixture.analyses.map((analysis, i) => ({
  analysis,
  number: i + 1,
  revision: fixture.specs.find((s) => s.revision === analysis.specRevision),
  member: "Ada",
}));
const [first, second, notPoolable] = sides as [Side, Side, Side];

const markup = (compared: readonly Side[]) => renderToStaticMarkup(<CompareView sides={compared} name={name} onClose={vi.fn()} />);

describe("the comparison's figures", () => {
  it("share one row order, every study either pooled, and one scale over both", () => {
    const columns = [columnOf(first, name), columnOf(second, name)];
    const { order, mixed, scale } = shared(columns);
    expect(order).toEqual(["paper-1", "paper-2", "paper-3"]);
    expect(mixed).toBe(false);
    expect(scale(columns[0]!)).toBe(scale(columns[1]!));
    expect(scale(columns[0]!).kind).toBe("log");
    expect(scale(columns[0]!).domain[0]).toBeLessThan(1.1);
    expect(scale(columns[0]!).domain[1]).toBeGreaterThan(3.7);
    expect(rowsIn(columns[1]!, order, name).at(-1)).toEqual({ key: "paper-3", label: TITLES["paper-3"], leftOut: true });
  });

  it("set each column's cells, a not-poolable one's without an estimate", () => {
    expect(columnOf(first, name).cells).toEqual({ estimate: "1.80", interval: "1.30 to 2.40", iSquared: "12.50%", k: "3", model: "Random effects (REML)" });
    expect(columnOf(notPoolable, name).cells).toEqual({ estimate: "Not poolable", interval: "—", iSquared: "—", k: "—", model: "Fixed effect" });
    expect(columnOf(notPoolable, name).title).toBe("Result 3 · Fixed effect · rev 2 · Ada");
  });

  it("head a result of several estimates with the first, named, give no one estimate's model, k or I² as the result's, and keep an estimate beside studies set aside", () => {
    const built = new FixtureBuilder().spec("s").analysis("t", "s", "TwoEstimates").analysis("u", "s", "SetAside").build();
    const revision = { ...built.specs[0]!, plan: TWO_ESTIMATES_PLAN };
    const [two, aside] = built.analyses.map((analysis, i) => columnOf({ analysis, number: i + 1, revision, member: "Ada" }, name));
    expect(two!.title).toBe("Result 1 · rev 1 · Ada");
    expect(two!.headlineOf).toBe("Random effects (REML) · step s1 · first of 2 estimates");
    expect(aside!.title).toBe("Result 2 · Random effects (REML) · k = 3 · rev 1 · Ada");
    expect(aside!.headlineOf).toBeUndefined();
    expect(two!.cells).toEqual({ estimate: "1.80 +1 more", interval: "1.30 to 2.40", iSquared: "—", k: "—", model: "2 estimates" });
    expect(aside!.cells).toMatchObject({ estimate: "1.80", interval: "1.30 to 2.40", iSquared: "12.50%", k: "3" });
    expect(aside!.headline).toEqual({ estimate: "1.80", lower: "1.30", upper: "2.40" });
    const html = renderToStaticMarkup(<CompareView sides={[{ analysis: built.analyses[0]!, number: 1, revision, member: "Ada" }, first]} name={name} onClose={vi.fn()} />);
    expect(html).toContain("<p class=\"text-sm\">Random effects (REML) · step s1 · first of 2 estimates</p>");
  });

  it("give each plot its own scale when the measures differ, and say so", () => {
    const linear = { ...columnOf(second, name), measure: AnalysisMeasure_Kind.Unspecified };
    const columns = [columnOf(first, name), linear];
    const { mixed, scale } = shared(columns);
    expect(mixed).toBe(true);
    expect([scale(columns[0]!).kind, scale(linear).kind]).toEqual(["log", "linear"]);
  });
});

describe("the comparison", () => {
  it("names what differs between the revisions, and closes", () => {
    const html = markup([first, second]);
    expect(html).toContain("Result 2 against Result 1: Added the exclusion of A second report of one cohort; changed step s1.");
    expect(html).toContain(">Close comparison<");
  });

  it("draws a column per result with its title line, a 32px headline and a forest plot, a study it left out as an empty row", () => {
    const html = markup([first, second]);
    expect(html).toContain("repeat(2, minmax(0, 1fr))");
    expect(html).toContain("Result 1 · Random effects (REML) · k = 3 · rev 1 · Ada");
    expect(html).toContain("Result 2 · Fixed effect · k = 2 · rev 2 · Ada");
    expect(html.match(/text-\[32px\]/g)).toHaveLength(2);
    expect(html).not.toContain("text-[64px]");
    expect(html).toContain(`aria-label="Result 1&#x27;s forest plot"`);
    expect(html).toContain(`aria-label="Result 2&#x27;s forest plot"`);
    expect(html.match(/left out/g)?.length).toBeGreaterThan(0);
  });

  it("tables estimate, interval, I², k and model, the cells that changed from the first in bold", () => {
    const html = markup([first, second]);
    for (const header of ["Estimate", "95% CI", "I²", "k", "Model"]) expect(html).toContain(header);
    expect(html.match(/<strong data-changed="">([^<]*)<\/strong>/g)).toEqual([
      '<strong data-changed="">2</strong>',
      '<strong data-changed="">Fixed effect</strong>',
    ]);
  });

  it("compares a not-poolable result like any other, and three at once", () => {
    const html = markup([first, second, notPoolable]);
    expect(html).toContain("repeat(3, minmax(0, 1fr))");
    expect(html).toContain("Result 3 against Result 1: ");
    expect(html).toMatch(/text-\[32px\][^>]*>Not poolable</);
    expect(html).not.toContain("each plot keeps a scale of its own");
  });
});

const users = (...rows: [string, string][]) => rows.map(([id, name]) => ({ id, name, email: "", country: "" }));
const client = (seed?: ReturnType<typeof users>) => {
  const queries = new QueryClient();
  if (seed) queries.setQueryData(usersQuery().queryKey, seed);
  return queries;
};

const compared = fixture.analyses.slice(0, 2).map((a) => ({ ...a, userId: "user:aaaaaaaa" }));
const compare = (queries: QueryClient) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <Compare topicId="t1" shelf={shelfOf(compared, compared)} />
    </QueryClientProvider>,
  );

describe("the comparison's member", () => {
  it("is the member's tagged name", () => {
    expect(compare(client(users(["user:aaaaaaaa", "Ada"])))).toContain("aaaaaaaa · \u2068Ada\u2069");
  });

  it("reads Loading… while the users load", () => {
    expect(compare(client())).toContain("Loading…");
  });

  it("is the bare tag for a member with no name", () => {
    expect(compare(client(users(["user:aaaaaaaa", ""])))).toContain("aaaaaaaa");
  });
});
