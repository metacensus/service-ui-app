import { ApiError } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FixtureBuilder } from "../fake/fixtures";
import { inView } from "../shelf/useShelf";
import { shelfTabs, ShelfView } from "../shelf/Shelf";
import { RunBlockView, RunEnded } from "./RunBlock";
import { runFailure, RunButtonView } from "./RunButton";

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
    expect(block(complete, true)).toMatch(/<li[^>]*id="run-a1"[^>]*tabindex="-1"/);
  });

  it("marks where a run ended with its line and a way back to its block", () => {
    const html = renderToStaticMarkup(<RunEnded analysis={failed!} />);
    expect(html).toContain('aria-label="Run ended"');
    expect(html).toContain("Run failed · rev 2 · Python: The fit did not converge.");
    expect(html).toContain("Go to run");
  });
});

describe("Run", () => {
  it("waits for a sandbox before it can run", () => {
    const html = renderToStaticMarkup(<RunButtonView sandbox={undefined} steps={1} starting={false} error={undefined} onRun={vi.fn()} />);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Run<\/button>/);
    expect(html).toContain("Choose a sandbox");
  });

  it("is unavailable, and says why, while the plan has no steps", () => {
    const html = renderToStaticMarkup(<RunButtonView sandbox="python" steps={0} starting={false} error={undefined} onRun={vi.fn()} />);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Run<\/button>/);
    expect(html).toContain("The plan has no steps yet");
    const ready = renderToStaticMarkup(<RunButtonView sandbox="python" steps={1} starting={false} error={undefined} onRun={vi.fn()} />);
    expect(ready).not.toMatch(/<button[^>]*disabled/);
    expect(ready).not.toContain("no steps");
  });

  it("asks for the studies to be confirmed again when the revision is no longer confirmed", () => {
    const unconfirmed = new ApiError("POST", "/api/topic/t1/analysis", 409, JSON.stringify({ error: "No member has confirmed this revision.", code: "unconfirmed" }));
    expect(runFailure(unconfirmed)).toBe("This revision is no longer confirmed. Confirm the studies again to run them.");
    expect(runFailure(new ApiError("POST", "/api/topic/t1/analysis", 500, "{}"))).toBe("The run could not start. Try again.");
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
