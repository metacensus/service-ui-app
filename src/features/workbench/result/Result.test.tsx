import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AnalysisNotPoolable_Reason, type AnalysisStudyEstimate } from "@metacensus/library-api";
import { FixtureBuilder, LEFT_OUT_PAPER, LEFT_OUT_PLAN, LEFT_OUT_TWICE_PLAN, SET_ASIDE_PAPER, TWO_ESTIMATES_PLAN } from "../fake/fixtures";
import { countedTo } from "./Headline";
import { forestScale, ForestPlot } from "./ForestPlot";
import { planLines } from "./PlanFold";
import { usersQuery } from "@/features/members/queries";
import type { SectionProps } from "../shell/section";
import { shelfOf } from "../shelf/fixtures";
import Result, { ResultView, type ResultViewProps } from "./Result";

vi.mock("@/features/papers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/papers")>()),
  PaperLink: ({ paperId }: { paperId: string }) => <a>{`Paper ${paperId}`}</a>,
}));

const fixture = new FixtureBuilder()
  .spec("s", { revision: 2 })
  .analysis("a1", "s", "Complete", { owner: "u7" })
  .analysis("a2", "s", "Failed", { error: "The fit did not converge." })
  .analysis("a3", "s", "Running")
  .analysis("a4", "s", "NotPoolable")
  .analysis("a5", "s", "TwoEstimates")
  .analysis("a6", "s", "SetAside")
  .analysis("a7", "s", "LeftOutOfOne")
  .analysis("a8", "s", "LeftOutTwice")
  .build();
const [complete, failed, running, notPoolable, two, aside, leftOut, leftTwice] = fixture.analyses;
const revision = fixture.specs.at(-1)!;

const markup = (over: Partial<ResultViewProps>) =>
  renderToStaticMarkup(
    <ResultView analysis={complete} number={2} revision={revision} member="Ada" topicId="t1" name={(id) => `Paper ${id}`} {...over} />,
  );

const count = (html: string, text: string) => html.split(text).length - 1;

describe("the result", () => {
  it("names itself, its model, k, revision and member, with its gates, and heads with the pooled estimate", () => {
    const html = markup({});
    expect(html).toContain("Result 2 · Random effects (REML) · k = 3 · rev 2 · Ada");
    expect(html).toContain("Gates passed");
    expect(html).toContain('aria-label="Odds ratio 1.80, 95% CI 1.30 to 2.40"');
    expect(html).toContain("text-[64px]");
  });

  it("reads its narrative with each reference resolved, and each of the server's cautions", () => {
    const html = markup({});
    expect(html).toContain("1.80 times those of non-carriers (95% CI 1.30 to 2.40)");
    expect(html).toContain("Fewer than five studies were pooled.");
    expect(html).toContain("Too few studies to measure how much they disagree.");
  });

  it("draws a tab per finding, the forest plot with a row per study and the pooled diamond", () => {
    const html = markup({});
    for (const tab of ["Forest", "Heterogeneity", "Leave one out", "Data"]) expect(html).toContain(`>${tab}<`);
    expect(html).toContain('aria-label="Forest plot"');
    expect(html).toContain("Paper paper-1: 1.80 (95% CI 1.10 to 2.90)");
    expect(html).toContain("Pooled: 1.80 (95% CI 1.30 to 2.40)");
  });

  it("cautions a result whose last plan was set after an earlier result was available, and does not say a result was seen", () => {
    const receipt = complete!.receipt!;
    const seen = { ...complete!, receipt: { ...receipt, fits: [{ ...receipt.fits[0]!, afterResultSeen: true }] } };
    expect(markup({ analysis: seen })).toContain("This plan was set after an earlier result was available.");
    expect(markup({ analysis: seen })).not.toContain("was seen");
    expect(markup({})).not.toContain("earlier result was available");
  });

  it("says why the studies are not poolable and what would unblock them, with no plot or tabs", () => {
    const html = markup({ analysis: notPoolable, number: 4 });
    expect(html).toContain("Not poolable");
    expect(html).toContain("Fewer than two studies remain.");
    expect(html).toContain("To pool them: Include a second study.");
    expect(html).not.toContain("Forest");
    expect(html).not.toContain('role="tablist"');
  });

  it("shows every estimate, each captioned with its model, step and k, and says them once, not in the title", () => {
    const html = markup({ analysis: two, revision: { ...revision, plan: TWO_ESTIMATES_PLAN } });
    expect(html).toContain("Random effects (REML) · step s1 · k = 3");
    expect(html).toContain("Fixed effect · step s3 · k = 3");
    expect(html).toContain('aria-label="Odds ratio 1.80, 95% CI 1.30 to 2.40"');
    expect(html).toContain('aria-label="Odds ratio 1.60, 95% CI 1.20 to 2.10"');
    expect(html.match(/text-\[64px\]/g)).toHaveLength(1);
    expect(html).toContain("Result 2 · rev 2 · Ada");
    expect(html).not.toContain("Result 2 · Random");
  });

  it("chooses the estimate once, above one set of tabs under their ordinary names", () => {
    const html = markup({ analysis: two, revision: { ...revision, plan: TWO_ESTIMATES_PLAN } });
    expect(html).toContain("Estimate shown below");
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    for (const tab of ["Forest", "Heterogeneity", "Leave one out", "Data"]) expect(html.match(new RegExp(`>${tab}<`, "g"))).toHaveLength(1);
    expect(markup({ analysis: complete })).not.toContain("Estimate shown below");
  });

  it("shows the estimate of a result that set a study aside, and says which estimate left it out and why", () => {
    const html = markup({ analysis: aside, name: (id) => `Paper ${id}` });
    expect(html).toContain('aria-label="Odds ratio 1.80, 95% CI 1.30 to 2.40"');
    expect(html).toContain(`Left out of Random effects (REML) · step s1: Paper ${SET_ASIDE_PAPER}.`);
    expect(html).toContain("Adjusted and unadjusted ratios are mixed.");
    expect(html).toContain(">Forest<");
    expect(html).not.toContain("Not poolable");
  });

  it("names only the estimate that left a study out, never one that pooled it, and gives its reason once, on its line", () => {
    const html = markup({ analysis: leftOut, revision: { ...revision, plan: LEFT_OUT_PLAN } });
    expect(html).toContain(`Left out of Fixed effect · step s5: Paper ${LEFT_OUT_PAPER}. The agent declined to pool.`);
    expect(html).not.toContain("Left out of Random effects");
    expect(count(html, "The agent declined to pool.")).toBe(1);
  });

  it("gives a study set aside twice each reason only beside its own estimate", () => {
    const html = markup({ analysis: leftTwice, revision: { ...revision, plan: LEFT_OUT_TWICE_PLAN } });
    expect(html).toContain(`<p>Left out of Random effects (REML) · step s2: Paper ${LEFT_OUT_PAPER}. Adjusted and unadjusted ratios are mixed.</p>`);
    expect(html).toContain(`<p>Left out of Fixed effect · step s6: Paper ${LEFT_OUT_PAPER}. The agent declined to pool.</p>`);
    expect([count(html, "Adjusted and unadjusted"), count(html, "The agent declined")]).toEqual([1, 1]);
  });

  it("prints beneath the lines only the finding's reasons no line shows", () => {
    const named = leftOut!.findings.at(-1)!.notPoolable!;
    const elsewhere = { ...named.studies[0]!, paperId: "paper-9", rowId: "paper-9-0" };
    const finding = { ...named, studies: [...named.studies, elsewhere], reasons: [AnalysisNotPoolable_Reason.Declined, AnalysisNotPoolable_Reason.MixedAdjustment] };
    const analysis = { ...leftOut!, findings: [...leftOut!.findings.slice(0, -1), { ...leftOut!.findings.at(-1)!, notPoolable: finding }] };
    const html = markup({ analysis, revision: { ...revision, plan: LEFT_OUT_PLAN } });
    expect(html).toContain("<p>Left out of Random effects (REML) · step s1: Paper paper-9.</p>");
    expect(html).toContain(`<p>Left out of Fixed effect · step s5: Paper ${LEFT_OUT_PAPER}. The agent declined to pool.</p>`);
    expect(html).toContain("<p>Left out of Fixed effect · step s5: Paper paper-9.</p>");
    expect(html).toContain("<p>Adjusted and unadjusted ratios are mixed.</p>");
    expect(count(html, "The agent declined to pool.")).toBe(1);
  });

  it("claims no study left out where the finding names none, still gives its reasons, and names a study every estimate pooled as set aside", () => {
    const named = aside!.findings.at(-1)!;
    const naming = (studies: AnalysisStudyEstimate[]) => ({
      ...aside!,
      findings: [...aside!.findings.slice(0, -1), { ...named, notPoolable: { ...named.notPoolable!, studies } }],
    });
    const html = markup({ analysis: naming([]) });
    expect(html).toContain("Set aside");
    expect(html).toContain("Adjusted and unadjusted ratios are mixed.");
    expect(html).not.toContain("Left out of");
    const pooled = markup({ analysis: naming([{ ...named.notPoolable!.studies[0]!, paperId: "paper-1" }]) });
    expect(pooled).toContain("Set aside, though every estimate pooled it: Paper paper-1.");
    expect(pooled).not.toContain("Left out of");
    expect(markup({ analysis: aside, name: (id) => id, revision: { ...revision, plan: [] } })).toContain(`Left out of step s1: ${SET_ASIDE_PAPER}.`);
  });

  it("heads the summary of a result of several estimates with the estimate it is about, and an ordinary one's with nothing", () => {
    expect(markup({ analysis: two, revision: { ...revision, plan: TWO_ESTIMATES_PLAN } })).toContain('<p class="font-medium">About Random effects (REML) · step s1</p>');
    expect(markup({})).not.toContain("About ");
  });

  it("names the estimate each caution of a result of several is about, and leaves an ordinary result's unnamed", () => {
    const html = markup({ analysis: two, revision: { ...revision, plan: TWO_ESTIMATES_PLAN } });
    expect(html.match(/<li>[^<]*<\/li>/g)).toEqual([
      "<li>Random effects (REML) · step s1: Fewer than five studies were pooled.</li>",
      "<li>Random effects (REML) · step s1: Too few studies to measure how much they disagree.</li>",
      "<li>Fixed effect · step s3: Fewer than five studies were pooled.</li>",
      "<li>Fixed effect · step s3: Too few studies to measure how much they disagree.</li>",
    ]);
    expect(markup({})).toContain("<li>Fewer than five studies were pooled.</li>");
  });

  it("says the plan could not be read when its read fails, and not while it loads", () => {
    expect(markup({ revision: undefined, planUnread: true })).toContain("The plan could not be read, so the model and the heterogeneity are not shown.");
    expect(markup({ revision: undefined })).not.toContain("could not be read");
  });

  it("draws an ordinary result with no step caption and no set-aside notice", () => {
    const html = markup({});
    expect(html).not.toContain("· step s");
    expect(html).not.toContain("Set aside");
    expect(html).toContain(">Forest<");
  });

  it("says a failed run's error, and that a running one shows once it ends", () => {
    expect(markup({ analysis: failed, number: 1 })).toContain("Result 1 failed: The fit did not converge.");
    expect(markup({ analysis: running, number: 3 })).toContain("Result 3 is running. It shows here once it ends.");
    expect(markup({ analysis: undefined })).toContain("No result yet.");
  });
});

describe("the headline", () => {
  it("counts each figure up to its own places", () => {
    expect([countedTo("1.80", 0), countedTo("1.80", 0.5), countedTo("1.80", 1)]).toEqual(["0.00", "0.90", "1.80"]);
  });
});

describe("the forest plot", () => {
  const rows = [
    { key: "a", label: "A", estimate: 2, lower: 1.2, upper: 3.5, weight: 0.6 },
    { key: "b", label: "B", estimate: 0.8, lower: 0.5, upper: 1.4, weight: 0.4 },
    { key: "c", label: "C", leftOut: true as const },
  ];

  it("shares a scale that holds every interval and the line of no effect", () => {
    expect(forestScale(rows, undefined, "log")).toEqual({ kind: "log", domain: [0.4, 4.375], none: 1 });
    expect(forestScale(rows, undefined, "linear").domain[0]).toBeLessThan(0);
  });

  it("draws the rows in the order a caller shares, a left-out row empty", () => {
    const html = renderToStaticMarkup(
      <ForestPlot label="Forest plot" measure="Odds ratio" rows={rows} scale={forestScale(rows, undefined, "log")} order={["b", "c", "a"]} />,
    );
    expect(html.indexOf("B: 0.8")).toBeLessThan(html.indexOf("A: 2"));
    expect(html).toContain("C (left out)");
    expect(html.match(/class="mc-chart-mark"/g)).toHaveLength(2);
  });
});

describe("the folded plan", () => {
  it("reads each half as one line", () => {
    expect(planLines(revision)).toEqual({
      data: "outcome toxicity · exposure variant · comparator wild type · Odds ratio",
      model: "pool(method=random_effects, tau_squared=reml)",
    });
  });
});

const users = (...rows: [string, string][]) => rows.map(([id, name]) => ({ id, name, email: "", country: "" }));
const client = (seed?: ReturnType<typeof users>) => {
  const queries = new QueryClient();
  if (seed) queries.setQueryData(usersQuery().queryKey, seed);
  return queries;
};

const result = (queries: QueryClient) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <Result topicId="t1" view={{} as SectionProps["view"]} spec={{} as SectionProps["spec"]} chat={{ fill: () => undefined, explain: () => undefined }} shelf={{ ...shelfOf([complete!]), selected: complete }} />
    </QueryClientProvider>,
  );

describe("the result's member", () => {
  it("is the member's tagged name", () => {
    expect(result(client(users(["u7", "Ada"])))).toContain("u7 · \u2068Ada\u2069");
  });

  it("reads Loading… while the users load", () => {
    expect(result(client())).toContain("Loading…");
  });
});
