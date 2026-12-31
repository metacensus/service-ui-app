// @vitest-environment jsdom
import { ApiError, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { listPapers, createPublication, createPaper, getFileLimit } = vi.hoisted(() => ({
  listPapers: vi.fn(),
  createPublication: vi.fn(),
  createPaper: vi.fn(),
  getFileLimit: vi.fn(),
}));
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: { listPapers, createPublication, createPaper, getFileLimit } } }));
vi.mock("@/lib/routerLink", () => ({ useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }) }));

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

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

/** Types into the identifier field the way a person does, then looks up. */
const lookUp = async (identifiers: string) => {
  const field = host!.querySelector("textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, identifiers);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => field.form!.requestSubmit());
  for (let i = 0; i < 6; i++) await settle();
};

const asked = (value: string) =>
  createPublication.mock.calls.filter(([request]) => request.identifier.value === value).length;

beforeEach(() => {
  vi.clearAllMocks();
  listPapers.mockResolvedValue([]);
  getFileLimit.mockResolvedValue({ maxBytes: 1_000_000 });
});

describe("looking up several identifiers", () => {
  it("asks the server again, after a row failed, for the same list looked up again", async () => {
    let failing = true;
    createPublication.mockImplementation(async ({ identifier }: { identifier: { value: string } }) => {
      if (identifier.value === "222" && failing) throw new ApiError("POST", "/publication", 500, "");
      return publication(`pub-${identifier.value}`, identifier.value, `Author${identifier.value}`);
    });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <QueryClientProvider client={new QueryClient()}>
          <AddPaperForm topicId="t1" onDone={() => {}} />
        </QueryClientProvider>,
      ),
    );

    await lookUp("111 222 333");
    expect(asked("111")).toBe(1);
    expect(asked("222")).toBe(1);

    failing = false;
    await lookUp("111 222 333");
    expect(asked("222")).toBe(2);
    expect(host.textContent).toContain("Author222");
  });
});
