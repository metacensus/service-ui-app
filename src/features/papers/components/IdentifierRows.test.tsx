// @vitest-environment jsdom
import { ApiError, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { listPapers, createPublication, createPaper } = vi.hoisted(() => ({
  listPapers: vi.fn(),
  createPublication: vi.fn(),
  createPaper: vi.fn(),
}));
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: { listPapers, createPublication, createPaper } } }));

import { parseEntries } from "../model/identifiers";
import { IdentifierRows } from "./IdentifierRows";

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

const publication = (id: string, pmid: string, family: string): Publication => ({
  id,
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: pmid }],
  title: `Work by ${family}`,
  journal: "J Sleep",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family, given: "Jane", literal: "", orcid: "" }],
});

const held = publication("pub-1", "111", "Smith");
const fresh = publication("pub-2", "222", "Jones");
const another = publication("pub-3", "444", "Brown");

const text = () => host!.textContent ?? "";
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (name: RegExp | string) =>
  [...host!.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? "")));

/** Looks up `111 222 333 444 bad`: 111 is a paper the topic holds, 333 resolves to nothing, `bad` is no identifier. */
const mount = async () => {
  listPapers.mockResolvedValue([{ id: "p1", topicId: "t1", publicationId: "pub-1", authorId: "u1", publication: held }]);
  createPublication.mockImplementation(async ({ identifier }: { identifier: { value: string } }) => {
    const found = { "111": held, "222": fresh, "444": another }[identifier.value];
    if (!found) throw new ApiError("POST", "/publication", 404, "");
    return found;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <IdentifierRows topicId="t1" entries={parseEntries("111 222 333 444 bad")} onBusy={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    ),
  );
  for (let i = 0; i < 6; i++) await settle();
};

beforeEach(() => vi.clearAllMocks());

describe("several identifiers", () => {
  it("shows a row each, named as a hit is, with the held paper marked, the reasons, and the rest selected", async () => {
    await mount();

    expect(text()).toContain("2021\u00a0Smith");
    expect(text()).toContain("In the topic");
    expect(text()).toContain("2021\u00a0Jones");
    expect(text()).toContain("No paper with that identifier.");
    expect(text()).toContain("bad is not a DOI, a PMID or a PMCID.");
    expect(text()).toContain("3 of 5 identifiers resolved; 2 did not.");
    expect(button("Add 2 selected")).toBeDefined();
  });

  it("shows the identifier pasted beneath a resolved paper's name, and the note in its place when there is one", async () => {
    await mount();

    const row = (name: string) => [...host!.querySelectorAll('[role="row"]')].find((r) => r.textContent?.includes(name))!.textContent;
    expect(row("2021\u00a0Jones")).toContain("222");
    expect(row("2021\u00a0Brown")).toContain("444");
    expect(row("2021\u00a0Smith")).toContain("In the topic");
    expect(row("2021\u00a0Smith")).not.toContain("111");
  });

  it("adds the selected through importRun, with its summary, and leaves the ones that failed selected", async () => {
    createPaper.mockImplementation(async ({ publicationId }: { publicationId: string }) => {
      if (publicationId === "pub-3") throw new ApiError("POST", "/paper", 500, "");
      return {};
    });
    await mount();

    act(() => button("Add 2 selected")!.click());
    for (let i = 0; i < 6; i++) await settle();

    expect(createPaper.mock.calls.map(([call]) => call)).toEqual([
      { topicId: "t1", publicationId: "pub-2" },
      { topicId: "t1", publicationId: "pub-3" },
    ]);
    expect(text()).toContain("1 added, 1 not added.");
    expect(button("Add 1 selected")).toBeDefined();
  });
});
