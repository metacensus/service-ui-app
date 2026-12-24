import type { Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RunPicker } from "./ResultsIndex";
import { runsQuery } from "./runQueries";
import runJson from "./testdata/Run.json";

vi.mock("@/lib/next-navigation-compat", () => ({
  usePathname: () => "/topics/t1/topic-review/results",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const sealed = runJson as Run;
const writing = { ...sealed, id: "run-writing", name: "still-writing", recorded: "2026-12-20T00:00:00Z", seal: undefined } as Run;

const render = (runs: Run[]) => {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, runs);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <RunPicker topicId="t1" />
    </QueryClientProvider>
  );
};

describe("RunPicker", () => {
  it("lists every run and selects the newest sealed one", () => {
    const html = render([sealed, writing]);
    expect(html).toContain(sealed.name);
    expect(html).toContain(writing.name);
    expect(html).toMatch(new RegExp(`<option value="${sealed.id}"[^>]*selected`));
  });

  it("lists every run when none is sealed", () => {
    const html = render([writing, { ...writing, id: "run-earlier", name: "earlier-writing", recorded: "2026-12-10T00:00:00Z" }]);
    expect(html).toContain("still-writing");
    expect(html).toContain("earlier-writing");
    expect(html).toContain("No sealed run");
  });
});
