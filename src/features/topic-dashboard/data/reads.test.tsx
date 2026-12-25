import { runsQuery } from "@/features/extraction";
import type { Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useExtraction } from "./reads";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/", searchStr: search.value }),
}));

const run = (id: string, recorded: string, sealed: boolean) => ({ id, name: `run ${id}`, recorded, ...(sealed && { seal: {} }) }) as unknown as Run;

/** What `useExtraction` selects over the topic's runs, as the run's id (or `none`), whether none is sealed, and whether the URL names an unknown run. */
const read = (runs: Run[]) => {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, runs);
  const Probe = () => {
    const { run: selected, noneSealed, unknownRun } = useExtraction("t1");
    return <p>{`${selected?.id ?? "none"} ${noneSealed} ${unknownRun}`}</p>;
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>
  );
};

describe("the dashboard's run", () => {
  const runs = [run("old", "2026-01-01T00:00:00Z", true), run("early-draft", "2026-02-01T00:00:00Z", false), run("new", "2026-03-01T00:00:00Z", true), run("draft", "2026-04-01T00:00:00Z", false)];

  beforeEach(() => {
    search.value = "";
  });

  it("is the newest sealed run, not a newer one still being written", () => {
    expect(read(runs)).toContain("new false false");
  });

  it("is the run the URL names, though it is unsealed and not the newest", () => {
    search.value = "run=early-draft";
    expect(read(runs)).toContain("early-draft false false");
  });

  it("is none, and unknown, when the URL names a run the topic lacks", () => {
    search.value = "run=gone";
    expect(read(runs)).toContain("none false true");
  });

  it("is none when no run is sealed, and says so", () => {
    expect(read([runs[1]!, runs[3]!])).toContain("none true false");
  });

  it("is none, with no claim about seals, for a topic with no run", () => {
    expect(read([])).toContain("none false false");
  });
});
