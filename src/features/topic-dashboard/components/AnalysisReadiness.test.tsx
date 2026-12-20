import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnalysisReadiness from "./AnalysisReadiness";

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());

const render = (mandatory: { judged: number; total: number } | null, hasRun = true) =>
  renderToStaticMarkup(<AnalysisReadiness topicId="t1" hasRun={hasRun} mandatory={mandatory} />);

describe("AnalysisReadiness", () => {
  it("says how many mandatory items are judged and links to adjudication while some are not", () => {
    const html = render({ judged: 2, total: 6 });
    expect(html).toContain("Further adjudication needed before analysis");
    expect(html).toContain("2 of 6 mandatory items judged. Adjudicate the rest, then return here to run analyses.");
    expect(html).toContain('href="/topics/t1/topic-review"');
  });

  it("says every mandatory item is judged once all are", () => {
    const html = render({ judged: 6, total: 6 });
    expect(html).toContain("Every mandatory item is judged");
    expect(html).toContain("6 of 6 mandatory items judged.");
  });

  it("says no item is mandatory, and does not claim any is judged, at a total of zero", () => {
    const html = render({ judged: 0, total: 0 });
    expect(html).toContain("No mandatory items");
    expect(html).toContain("Nothing needs a judgment before analysis.");
    expect(html).not.toContain("Every mandatory item is judged");
  });

  it("speaks generally while the count is unknown", () => {
    expect(render(null)).toContain("Not enough of the extracted data");
  });

  it("says analysis follows extraction, with nothing to adjudicate, when there is no run", () => {
    const html = render(null, false);
    expect(html).toContain("Analysis opens once the papers are extracted");
    expect(html).not.toContain("Adjudicate");
  });
});
