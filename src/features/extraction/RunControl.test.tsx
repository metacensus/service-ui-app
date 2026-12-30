// @vitest-environment jsdom
import type { Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunControl } from "./RunControl";
import { runsQuery } from "./queries";
import runJson from "./testdata/Run.json";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/topics/t1/topic-review/results", searchStr: search.value }),
  useNavigate: () => vi.fn(),
}));

const sealed = runJson as Run;
const writing = { ...sealed, id: "run-writing", name: "still-writing", recorded: "2026-12-20T00:00:00Z", seal: undefined } as Run;

const render = (runs: Run[]) => {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, runs);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <RunControl topicId="t1" to="/topics/t1/topic-review/results" />
    </QueryClientProvider>
  );
};

describe("RunControl", () => {
  beforeEach(() => {
    search.value = "";
  });

  it("lists every run and selects the newest sealed one", () => {
    const html = render([sealed, writing]);
    expect(html).toContain(sealed.name);
    expect(html).toContain(writing.name);
    expect(html).toMatch(new RegExp(`<option value="${sealed.id}"[^>]*selected`));
  });

  it("names the select with the Run label", () => {
    const doc = new DOMParser().parseFromString(render([sealed, writing]), "text/html");
    const label = [...doc.querySelectorAll("label")].find((l) => l.textContent === "Run");
    expect(label?.htmlFor).toBeTruthy();
    expect(doc.getElementById(label!.htmlFor)?.tagName).toBe("SELECT");
  });

  it("names the run when there is only one, with nothing to choose", () => {
    const html = render([sealed]);
    expect(html).toContain("Run:");
    expect(html).toContain(sealed.name);
    expect(html).not.toContain("<select");
  });

  it("lists a lone unsealed run, so a member can reach it", () => {
    const html = render([writing]);
    expect(html).toContain("<select");
    expect(html).toContain("still-writing");
    expect(html).toContain("No sealed run");
  });

  it("draws nothing when there is no run", () => {
    expect(render([])).toBe("");
  });

  it("lists every run when none is sealed", () => {
    const html = render([writing, { ...writing, id: "run-earlier", name: "earlier-writing", recorded: "2026-12-10T00:00:00Z" }]);
    expect(html).toContain("still-writing");
    expect(html).toContain("earlier-writing");
    expect(html).toContain("No sealed run");
    expect(html).not.toContain("Unknown run");
  });

  it("says the run is unknown when the URL names none the topic has, while a sealed run exists", () => {
    search.value = "run=gone";
    const html = render([sealed, writing]);
    expect(html).toContain("Unknown run");
    expect(html).not.toContain("No sealed run");
    expect(html).toContain(writing.name);
  });
});
