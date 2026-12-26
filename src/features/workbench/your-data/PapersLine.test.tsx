// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnalysisFilter_Operator, UnsignedClient, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFake, type FakeOptions } from "../fake/fake";
import { fakeFetch } from "../fake/serve";
import { yourDataFixture } from "./fixtures";
import { dataOf, fieldName, selectionKeeps, type RunData } from "./model";
import { PapersLine } from "./PapersLine";

const { client } = vi.hoisted(() => ({ client: {} as { unsigned?: unknown } }));
vi.mock("@/lib/apiClient", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/apiClient")>()), apiClient: client }));

const NAMES: Record<string, string> = { "paper-0": "Lemon study", "paper-1": "Apple trial", "paper-2": "Banana cohort", "paper-3": "Cherry report" };
vi.mock("@/features/papers", async (importOriginal) => {
  const names = { name: (id: string) => NAMES[id] ?? id, paper: () => ({ id: "" }) };
  return { ...(await importOriginal<typeof import("@/features/papers")>()), useTopicPapers: () => names };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = yourDataFixture();
const data: RunData = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
const saved: AnalysisSelection = fixture.specs.filter((spec) => spec.id === "as2").at(-1)!.selection!;
const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });
const withFilters = (...filters: AnalysisFilter[]): AnalysisSelection => ({ ...saved, filters });

let root: Root | undefined;
let host: HTMLElement | undefined;
let fake: ReturnType<typeof createFake>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  vi.useRealTimers();
});

const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(shown: AnalysisSelection | undefined, options: FakeOptions = {}, runData: RunData | null = data) {
  fake = createFake({ fixture, ...options });
  client.unsigned = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
  const queries = new QueryClient();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const render = (selection: AnalysisSelection | undefined) =>
    act(() => root!.render(<QueryClientProvider client={queries}><PapersLine topicId="t1" data={runData ?? undefined} shown={selection} /></QueryClientProvider>));
  render(shown);
  await settle();
  return { render };
}

const line = () => host!.querySelector("button")!;
const said = () => line().textContent!.replace(/\s+/g, " ").trim();
const items = () => [...host!.querySelectorAll("li")].map((li) => li.textContent);

describe("the papers line", () => {
  it("reads how many of the run's papers the selection keeps, and opens a list naming each", async () => {
    await mount(saved);
    expect(said()).toBe("Papers · 3 of 4 kept");
    expect(line().getAttribute("aria-expanded")).toBe("false");
    act(() => line().click());
    expect(line().getAttribute("aria-expanded")).toBe("true");
    expect(line().getAttribute("aria-controls")).toBe(host!.querySelector("ul")!.id);
    expect(items()).toEqual(["Apple trial", "Banana cohort", "Cherry report", "Lemon studyIt has no rows at this schema version."]);
    expect(3).toBe(selectionKeeps(data, saved).papers.length);
  });

  it("says why a paper left out is, naming the fields that dropped it by their labels", async () => {
    await mount(withFilters(keeps("setting", ["inpatient"])));
    act(() => line().click());
    expect(said()).toBe("Papers · 2 of 4 kept");
    expect(items()).toContain(`Banana cohortNo row passes ${fieldName(data, "setting")}.`);
    expect([...host!.querySelectorAll("li")].map((li) => li.dataset.paper)).toEqual(["kept", "kept", "left-out", "left-out"]);
  });

  it("follows the selection as it is edited: three changes inside 300 ms are one request, and a change after it another", async () => {
    const { render } = await mount(saved);
    expect(fake.state().previews).toHaveLength(1);
    render(withFilters(keeps("setting", ["inpatient"])));
    await settle(100);
    render(withFilters(keeps("setting", ["outpatient"])));
    await settle(100);
    render(withFilters(keeps("setting", ["inpatient", "outpatient"])));
    await settle(299);
    expect(fake.state().previews).toHaveLength(1);
    expect(host!.querySelector("[data-papers]")!.getAttribute("aria-busy")).toBe("true");
    await settle(1);
    expect(fake.state().previews).toHaveLength(2);
    expect(fake.state().previews[1]!.filters.map((filter) => filter.field)).toEqual(["outcome", "exposure", "comparator", "setting"]);
    await settle();
    expect(host!.querySelector("[data-papers]")!.getAttribute("aria-busy")).toBe("false");
    render(withFilters(keeps("setting", ["outpatient"])));
    await settle(300);
    expect(fake.state().previews).toHaveLength(3);
    expect(said()).toBe("Papers · 1 of 4 kept");
  });

  it("reads filters it has read already from what it holds", async () => {
    const { render } = await mount(saved);
    render(withFilters(keeps("setting", ["inpatient"])));
    await settle(300);
    render(saved);
    await settle(300);
    expect(fake.state().previews).toHaveLength(2);
    expect(said()).toBe("Papers · 3 of 4 kept");
  });

  it("sends nothing where no filter is set, and keeps every paper that holds a row", async () => {
    await mount({ ...saved, outcome: undefined, exposure: undefined, comparator: undefined, filters: [] });
    expect(fake.state().previews).toEqual([]);
    expect(said()).toBe("Papers · 3 of 3 kept");
  });

  it("says the list is unavailable where the preview is not served, and sends nothing of a value the list refuses", async () => {
    await mount(saved, { unpreviewed: true });
    expect(said()).toBe("Papers · unavailable");
    expect(line().disabled).toBe(true);
    expect(host!.textContent).toContain("could not be read");
    act(() => root!.unmount());
    root = undefined;
    host!.remove();
    await mount(withFilters(keeps("setting", ["on the moon"])));
    expect(said()).toBe("Papers · unavailable");
    expect(host!.textContent).toContain("does not offer");
    expect(fake.state().previews).toEqual([]);
  });

  it("says the list is unavailable where the data set is unread", async () => {
    await mount(saved, {}, null);
    expect(said()).toBe("Papers · unavailable");
    expect(fake.state().previews).toEqual([]);
  });
});
