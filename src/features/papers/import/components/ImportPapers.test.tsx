// @vitest-environment jsdom
import { Identifier_Scheme, type Hit, type Publication } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { listHits, listPapers, createPaper } = vi.hoisted(() => ({ listHits: vi.fn(), listPapers: vi.fn(), createPaper: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: { listHits, listPapers, createPaper, createPublication: vi.fn() } } }));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }),
}));

import { ImportPapers } from "./ImportPapers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no ResizeObserver, which DataTable reads to size its columns, and no getAnimations, which Swap reads.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: () => [] });
});

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const publication = (id: string, pmid: string, family: string, year: string, abstract: string): Publication => ({
  id,
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: pmid }],
  title: `Work by ${family}`,
  journal: "J Sleep",
  published: { year, month: "", day: "", season: "", medlineDate: "" },
  abstract,
  authors: [{ family, given: "Jane", literal: "", orcid: "" }],
});

/** One hit the topic holds, as paper p1, and one it does not. */
const hits: Hit[] = [
  { publication: publication("pub-1", "111", "Smith", "2021", "What the trial found."), paperId: "p1" },
  { publication: publication("pub-2", "222", "Jones", "2020", ""), paperId: "" },
];
const searched = "2026-12-15T15:00:00Z";

const topicPapers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    topicId: "t1",
    publicationId: `b${i + 1}`,
    authorId: "u1",
    publication: publication(`b${i + 1}`, `90${i}`, `Family${i}`, "2019", ""),
  }));

const text = () => host!.textContent ?? "";
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const click = (element: Element) => act(() => (element as HTMLElement).click());

/** Mounts the search and runs one. */
const search = async (held: number, items: Hit[] = hits) => {
  listHits.mockResolvedValue({ items, searched });
  listPapers.mockResolvedValue(topicPapers(held));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <ImportPapers topicId="t1" />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  const term = host.querySelector("textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(term, "sleep");
    term.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click([...host.querySelectorAll("button")].find((b) => b.textContent === "Search PubMed")!);
  await settle();
  await settle();
};

const toggle = (name: string) => host!.querySelector<HTMLElement>(`button[aria-label="Abstract of ${name}"]`)!;

beforeEach(() => vi.clearAllMocks());

describe("a done search", () => {
  it("says how many hits, how many of the topic's papers they find, and when PubMed was searched", async () => {
    await search(3);

    expect(text()).toContain("2 hits · finds 1 of the topic's 3 papers · PubMed searched");
  });

  it("counts the rows the table shows, and reads PubMed's cap against the answer's own length", async () => {
    const unnamed = (n: number): Hit[] => Array.from({ length: n }, () => ({ publication: undefined, paperId: "" }));

    await search(0, [...hits, ...unnamed(1)]);
    expect(text()).toContain("2 hits · PubMed searched");
    expect(text()).not.toContain("cap");

    act(() => root?.unmount());
    host?.remove();
    await search(0, [...hits, ...unnamed(98)]);
    expect(text()).toContain("2 hits, PubMed's cap: refine the term to see the rest");
  });

  it("leaves out the papers found when the topic has none", async () => {
    await search(0);

    expect(text()).toContain("2 hits · PubMed searched");
    expect(text()).not.toContain("finds");
  });
});

describe("a hit's row", () => {
  it("shows the paper's name, then its title, journal and year, with no Abstract column", async () => {
    await search(3);

    const headers = [...host!.querySelectorAll('[role="columnheader"]')].map((header) => header.textContent);
    expect(headers.join(" ")).toMatch(/Paper.*Title.*Journal.*Year/);
    expect(headers.join(" ")).not.toContain("Abstract");
    const row = [...host!.querySelectorAll('[role="row"]')].find((r) => r.textContent?.includes("Work by Smith"))!;
    expect(row.textContent).toMatch(/2021\u00a0Smith.*Work by Smith.*J Sleep.*2021/);
  });

  it("opens its abstract in a band beneath it, or says PubMed holds none", async () => {
    await search(3);
    expect(text()).not.toContain("What the trial found.");

    await click(toggle("2021\u00a0Smith"));
    expect(text()).toContain("What the trial found.");

    await click(toggle("2020\u00a0Jones"));
    expect(text()).toContain("PubMed holds no abstract for it.");
  });
});

describe("a run", () => {
  it("refreshes the topic's papers once it has added some", async () => {
    createPaper.mockResolvedValue({});
    await search(3);
    const row = [...host!.querySelectorAll('[role="row"]')].find((r) => r.textContent?.includes("Work by Jones"))!;
    await click(row.querySelector('input[type="checkbox"]')!);
    expect(listPapers).toHaveBeenCalledTimes(1);

    await click([...host!.querySelectorAll("button")].find((b) => b.textContent === "Add 1 selected")!);
    await settle();
    await settle();

    expect(createPaper).toHaveBeenCalledWith({ topicId: "t1", publicationId: "pub-2" });
    expect(text()).toContain("1 of 1 done.");
    expect(listPapers).toHaveBeenCalledTimes(2);
  });
});
