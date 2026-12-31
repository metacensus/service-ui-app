import type { Pipeline } from "../model/pipeline";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PipelineCard } from "./Pipeline";

vi.mock("@/features/papers", async (importOriginal) => (await import("../queryFixtures")).paperNamesStub(await importOriginal<object>()));
vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());

const segment = (key: string, count: number, state: string, tone: "positive" | "problem" | "neutral" | "progress", to: string) => ({
  key,
  count,
  state,
  tone,
  to,
  text: `${count} ${count === 1 ? "paper" : "papers"} ${state}`,
  title: `row: ${count} ${count === 1 ? "paper" : "papers"}, ${state}`,
});
const busy: Pipeline = {
  total: 4,
  proposed: true,
  rows: [
    { key: "topic", name: "In the topic", empty: "no papers", missing: [], segments: [segment("all", 4, "in the topic", "progress", "/papers")] },
    { key: "screen", name: "Title and abstract", empty: "no papers", missing: [], segments: [segment("for", 1, "for", "positive", "/papers"), segment("open", 2, "no majority yet", "neutral", "/papers")] },
    { key: "eligible", name: "Full text", empty: "no papers", missing: [], segments: [] },
    { key: "run", name: "Read by the run", note: "run 7", empty: "no papers read", missing: [], segments: [segment("failed", 1, "failed", "problem", "/results")] },
  ],
  newest: [{ paperId: "p9", isNew: true }, { paperId: "p8", isNew: false }],
};
const empty: Pipeline = { total: 0, proposed: false, rows: [], newest: [] };

const done = (pipeline: Pipeline) => ({ kind: "done" as const, pipeline, reads: { failed: () => false, retry: () => () => {} } });

const render = (state: Parameters<typeof PipelineCard>[0]["state"], member = true) =>
  renderToStaticMarkup(<PipelineCard topicId="t1" state={state} member={member} onSubmit={() => {}} />);

describe("PipelineCard", () => {
  it("is loading, then failed with a retry", () => {
    expect(render({ kind: "loading" })).toContain("Loading the papers");
    const failed = render({ kind: "failed", retry: () => {} });
    expect(failed).toContain("Could not load where the papers stand.");
    expect(failed).toContain("Try again");
  });

  it("draws each row's segments as links naming their count and unit, and the newest papers by name", () => {
    const html = render(done(busy));
    for (const name of ["In the topic", "Title and abstract", "Full text", "Read by the run", "run 7"]) expect(html).toContain(name);
    expect(html).toMatch(/<a [^>]*href="\/papers"[^>]*aria-label="row: 2 papers, no majority yet"[^>]*style="width:50%"/);
    expect(html).toMatch(/<a [^>]*href="\/results"[^>]*aria-label="row: 1 paper, failed"/);
    expect(html).toContain("1 paper for · 2 papers no majority yet");
    expect(html).toMatch(/<p class="[^"]*" aria-hidden="true">1 paper failed<\/p>/);
    expect(html).toContain("min-w-6");
    expect(html.indexOf("Name of p9")).toBeLessThan(html.indexOf("Name of p8"));
    expect(html.match(/>New</g)).toHaveLength(1);
    expect(html).toContain("It is not a decision.");
    expect(html).not.toContain("No screening proposed yet");
  });

  it("says in words, to assistive technology too, when a row holds no papers", () => {
    const html = render(done(busy));
    expect(html).toMatch(/<p class="[^"]*">no papers<\/p>/);
  });

  it("says when no screening is proposed and the way to propose one", () => {
    const html = render(done({ ...busy, proposed: false }));
    expect(html).toContain("No screening proposed yet");
    expect(html).toContain('href="/topics/t1/topic-papers"');
  });

  it("offers adding papers to members only, in the head and in the empty state", () => {
    const full = render(done(busy));
    expect(full).toMatch(/<a [^>]*href="\/topics\/t1\/topic-papers\?view=search"[^>]*>Search PubMed<\/a>/);
    expect(full).not.toContain("Import from PubMed");
    expect(full).toContain("Add paper");
    expect(render(done(busy), false)).not.toContain("Add paper");
    const none = render(done(empty));
    expect(none).toContain("Search PubMed or add one.");
    expect(none).toContain("Add paper");
    const stranger = render(done(empty), false);
    expect(stranger).toContain("The topic&#x27;s members add its papers.");
    expect(stranger).not.toContain("Add paper");
  });
});
