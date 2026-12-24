import { runsQuery } from "@/features/extraction";
import type { Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useExtraction } from "./reads";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("@/lib/next-navigation-compat", () => ({ useSearchParams: () => new URLSearchParams(search.value) }));

const run = (id: string, recorded: string, sealed: boolean) => ({ id, name: `run ${id}`, recorded, ...(sealed && { seal: {} }) }) as unknown as Run;

/** What `useExtraction` selects over the topic's runs, as the run's id (or `none`) and whether none is sealed. */
const read = (runs: Run[]) => {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, runs);
  const Probe = () => {
    const { run: selected, noneSealed } = useExtraction("t1");
    return <p>{`${selected?.id ?? "none"} ${noneSealed}`}</p>;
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
    expect(read(runs)).toContain("new false");
  });

  it("is the run the URL names, though it is unsealed and not the newest", () => {
    search.value = "run=early-draft";
    expect(read(runs)).toContain("early-draft false");
  });

  it("is none when no run is sealed, and says so", () => {
    expect(read([runs[1]!, runs[3]!])).toContain("none true");
  });

  it("is none, with no claim about seals, for a topic with no run", () => {
    expect(read([])).toContain("none false");
  });
});
