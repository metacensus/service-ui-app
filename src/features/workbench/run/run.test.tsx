import { ApiError } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FixtureBuilder } from "../fake/fixtures";
import { inView } from "../shelf/useShelf";
import { shelfTabs, ShelfView } from "../shelf/Shelf";
import { NO_STUDY } from "../studies/model";
import { RunBlockView, RunEnded } from "./RunBlock";
import { runFailure, RunButtonView, type RunButtonViewProps } from "./RunButton";

const [complete, failed, running] = new FixtureBuilder()
  .spec("s", { revision: 2 })
  .analysis("a1", "s", "Complete")
  .analysis("a2", "s", "Failed", { error: "The fit did not converge." })
  .analysis("a3", "s", "Running")
  .build().analyses;

const block = (analysis: typeof complete, folded: boolean) =>
  renderToStaticMarkup(<RunBlockView analysis={analysis!} folded={folded} onFoldedChange={vi.fn()} onOpen={vi.fn()} />);

describe("the run block", () => {
  it("shows a running run open, with its progress, however it is folded", () => {
    const html = block(running, true);
    expect(html).toContain("Running · rev 2 · Python");
    expect(html).toContain('role="progressbar"');
  });

  it("folds an ended run to one line that reopens it, a failure's error in that line", () => {
    expect(block(complete, true)).toContain("Run complete · rev 2 · Python");
    expect(block(complete, true)).toContain("Show run");
    expect(block(failed, true)).toContain("Run failed · rev 2 · Python: The fit did not converge.");
    expect(block(complete, false)).toContain("Fitted revision 2");
  });

  it("says a fit came after an earlier result was available, never that a result was seen", () => {
    const receipt = complete!.receipt!;
    const later = { ...complete!, receipt: { ...receipt, fits: [{ ...receipt.fits[0]!, afterResultSeen: true }] } };
    expect(block(later, false)).toContain("Fitted revision 2, after an earlier result was available");
    expect(block(later, false)).not.toContain("was seen");
    expect(block(complete, false)).not.toContain("earlier result");
  });

  it("offers to open an ended run's result, and is the target its completion reference goes to", () => {
    expect(block(complete, true)).toContain("Open result");
    expect(block(complete, false)).toContain("Open result");
    expect(block(running, true)).toContain("Open result");
    expect(block(complete, true)).toMatch(/<div[^>]*id="run-a1"[^>]*tabindex="-1"[^>]*role="group"/);
  });

  it("marks where a run ended with its line and a way back to its block", () => {
    const html = renderToStaticMarkup(<RunEnded analysis={failed!} />);
    expect(html).toContain('aria-label="Run ended"');
    expect(html).toContain("Run failed · rev 2 · Python: The fit did not converge.");
    expect(html).toContain("Go to run");
  });
});

describe("Run", () => {
  const view = (over: Partial<RunButtonViewProps> = {}) =>
    renderToStaticMarkup(<RunButtonView sandbox="python" held={[]} starting={false} error={undefined} onRun={vi.fn()} onGoToCounts={vi.fn()} {...over} />);
  const disabled = /<button[^>]*disabled[^>]*>Run<\/button>/;

  it("waits for a sandbox before it can run", () => {
    const html = view({ sandbox: undefined });
    expect(html).toMatch(disabled);
    expect(html).toContain("Choose a sandbox");
  });

  it("is unavailable, and says why, while the plan has no steps", () => {
    const html = view({ held: ["steps"] });
    expect(html).toMatch(disabled);
    expect(html).toContain("The plan has no steps yet");
    const ready = view();
    expect(ready).not.toMatch(/<button[^>]*disabled/);
    expect(ready).not.toContain("no steps");
  });

  it("is unavailable, and says how to name one, while no study remains", () => {
    expect(view({ held: ["studies"] })).toMatch(disabled);
    expect(view({ held: ["studies"] })).toContain(NO_STUDY);
    expect(view({ held: ["left out"] })).toMatch(disabled);
    expect(view({ held: ["left out"] })).toContain("Every study the spec names is left out. Put one back above, or ask the agent to propose others.");
  });

  it("is unavailable while counts are not set, and points to Counts", () => {
    const html = view({ held: ["counts"] });
    expect(html).toMatch(disabled);
    expect(html).toContain("Counts are not set, and the run pools from counts. Choose the events and the total under Your data.");
    expect(html).toContain("Go to Counts");
    expect(view()).not.toContain("Go to Counts");
  });

  it("says every reason at once, one line each", () => {
    const html = view({ held: ["steps", "studies", "counts"] });
    expect(html.match(/<p /g)).toHaveLength(3);
  });

  it("asks for the studies to be confirmed again when the revision is no longer confirmed", () => {
    const unconfirmed = new ApiError("POST", "/api/topic/t1/analysis", 409, JSON.stringify({ error: "No member has confirmed this revision.", code: "unconfirmed" }));
    expect(runFailure(unconfirmed)).toBe("This revision is no longer confirmed. Confirm the studies again to run them.");
    expect(runFailure(new ApiError("POST", "/api/topic/t1/analysis", 500, "{}"))).toBe("The run could not start. Try again.");
  });

  it("says why the revision is invalid, as the refusal does", () => {
    const invalid = (error: string) => new ApiError("POST", "/api/topic/t1/analysis", 400, JSON.stringify({ error, code: "analysis_invalid" }));
    expect(runFailure(invalid("the revision's plan has no steps"))).toBe("The run could not start: the revision's plan has no steps.");
    expect(runFailure(invalid(""))).toBe("The run could not start. Try again.");
  });
});

describe("the shelf", () => {
  it("holds a tab per analysis, numbered oldest first, a running one with a progress line", () => {
    const tabs = shelfTabs([complete!, failed!, running!]);
    expect(tabs.map((t) => [t.title, t.value])).toEqual([
      ["Result 1", "OR 1.80 (1.30–2.40)"],
      ["Result 2", "Failed"],
      ["Result 3", "Running"],
    ]);
    const html = renderToStaticMarkup(<ShelfView tabs={tabs} selected="a1" onSelect={vi.fn()} draft={undefined} ticked={[]} onTicked={vi.fn()} most={2} onCompare={vi.fn()} onAllResults={vi.fn()} />);
    expect(html.match(/role="progressbar"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Result 3 progress"');
  });

  it("shows the analysis chosen, else the latest that has ended, else the latest", () => {
    expect(inView([complete!, failed!, running!], "a1")?.id).toBe("a1");
    expect(inView([complete!, failed!, running!], undefined)?.id).toBe("a2");
    expect(inView([running!], undefined)?.id).toBe("a3");
  });
});
