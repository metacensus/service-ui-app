// @vitest-environment jsdom
import { ApiError, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { listPapers, createPublication, createPaper } = vi.hoisted(() => ({
  listPapers: vi.fn(),
  createPublication: vi.fn(),
  createPaper: vi.fn(),
}));
vi.mock("@/lib/apiClient", () => ({
  apiClient: { unsigned: { listPapers, createPublication, createPaper }, healthcheck: async () => ({ maxFileBytes: 1 }) },
  retryUnlessServed: () => false,
}));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }),
}));

import { AddPaperForm } from "./AddPaper";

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

const text = () => host!.textContent ?? "";
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (name: string) => [...host!.querySelectorAll("button")].find((b) => b.textContent === name)!;
const enter = (value: string) =>
  act(() => {
    const field = host!.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const lookUp = async () => {
  act(() => button("Look up").click());
  for (let i = 0; i < 4; i++) await settle();
};

const mount = () => {
  listPapers.mockResolvedValue([]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <AddPaperForm topicId="t1" onDone={() => {}} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
};

beforeEach(() => vi.clearAllMocks());

describe("looking up a list again", () => {
  it("asks the server again for a row that failed, and starts the rows afresh", async () => {
    let attempts = 0;
    createPublication.mockImplementation(async ({ identifier }: { identifier: { value: string } }) => {
      if (identifier.value === "222" && attempts++ === 0) throw new ApiError("POST", "/publication", 404, "");
      return publication(`pub-${identifier.value}`, identifier.value, `F${identifier.value}`);
    });
    createPaper.mockResolvedValue({ id: "p1" });
    mount();
    enter("111 222");

    await lookUp();
    expect(text()).toContain("1 of 2 identifiers resolved; 1 did not.");
    expect(createPublication).toHaveBeenCalledTimes(2);

    await lookUp();
    expect(createPublication).toHaveBeenCalledTimes(4);
    expect(text()).toContain("2 of 2 identifiers resolved.");
    expect(button("Add 2 selected")).toBeDefined();
  });

  it("starts the selection and the progress count afresh", async () => {
    createPublication.mockImplementation(async ({ identifier }: { identifier: { value: string } }) =>
      publication(`pub-${identifier.value}`, identifier.value, `F${identifier.value}`),
    );
    createPaper.mockResolvedValue({ id: "p1" });
    mount();
    enter("111 222");
    await lookUp();
    act(() => button("Add 2 selected").click());
    for (let i = 0; i < 4; i++) await settle();
    expect(text()).toContain("2 of 2 done.");

    await lookUp();

    expect(text()).not.toContain("2 of 2 done.");
  });

  it("cancels the run still resolving, so no entry is asked twice", async () => {
    const release: (() => void)[] = [];
    createPublication.mockImplementation(
      ({ identifier }: { identifier: { value: string } }) =>
        new Promise<Publication>((resolve) =>
          release.push(() => resolve(publication(`pub-${identifier.value}`, identifier.value, `F${identifier.value}`))),
        ),
    );
    mount();
    enter("111 222 333");

    act(() => button("Look up").click());
    await settle();
    expect(createPublication).toHaveBeenCalledTimes(1);

    act(() => button("Look up").click());
    for (let i = 0; i < 4; i++) await settle();
    // The second run waits for the entry in flight, so 111 is still asked once.
    expect(createPublication).toHaveBeenCalledTimes(1);

    release.shift()!();
    for (let i = 0; i < 4; i++) await settle();

    // The first run stops after that entry; the second then asks for its own first.
    const asked = createPublication.mock.calls.map(([{ identifier }]) => identifier.value);
    expect(asked).toEqual(["111", "111"]);
    // Let the second run finish, so no entry of it is left held for the next test.
    while (release.length) {
      release.shift()!();
      await settle();
    }
  });
});
