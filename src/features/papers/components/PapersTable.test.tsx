// @vitest-environment jsdom
import { Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { PaperNames, ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: {} } }));
vi.mock("@/hooks/useTopics", () => ({ useTopic: () => ({ data: { name: "Sleep" } }) }));
vi.mock("@/components/forms/CreateProtocol/BulkImportPapers", () => ({ BulkImportPapers: () => null }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/lib/routerLink", () => ({
  useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }),
}));

import { memberListQuery } from "@/features/members/queries";
import { selfQuery, topicVotesQuery } from "@/hooks/queries";
import { papersQuery, screeningQuery } from "../data/queries";
import { publicationsOf } from "../model/names";
import { Papers } from "./Papers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no ResizeObserver or getAnimations, which DataTable and Swap read.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.getAnimations = () => [];
});

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  navigate.mockReset();
});

const publication = (id: string, title: string, family: string, year: string): Publication => ({
  id,
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: "12345678" }],
  title,
  journal: "J Sleep",
  published: { year, month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family, given: "Jane", literal: "", orcid: "" }],
});

const rows = [
  { id: "p1", topicId: "t1", publicationId: "b1", authorId: "u1", recorded: "2026-03-01T00:00:00Z", publication: publication("b1", "Cannabis and sleep", "Smith", "2023") },
  { id: "p2", topicId: "t1", publicationId: "b2", authorId: "u1", recorded: "2026-03-02T00:00:00Z", publication: publication("b2", "Melatonin trial", "Jones", "2019") },
  { id: "p3", topicId: "t1", publicationId: "b3", authorId: "u1", recorded: "2026-03-03T00:00:00Z", publication: publication("b3", "Light exposure", "Brown", "2021") },
];

const mount = (member: boolean) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  queryClient.setQueryData(selfQuery.queryKey, { id: "u1" } as never);
  queryClient.setQueryData(memberListQuery("t1").queryKey, [{ id: member ? "u1" : "u2" }]);
  queryClient.setQueryData(papersQuery("t1").queryKey, rows);
  queryClient.setQueryData(screeningQuery("t1").queryKey, []);
  queryClient.setQueryData(topicVotesQuery("t1").queryKey, []);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={queryClient}>
        <PaperNames papers={publicationsOf(rows)}>
          <ToastProvider>
            <Papers topicId="t1" />
          </ToastProvider>
        </PaperNames>
      </QueryClientProvider>
    )
  );
};

const names = () => [...host!.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("a")?.textContent?.replace("Paper: ", ""));

const search = (text: string) => {
  const input = host!.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("the papers table", () => {
  it.each([
    ["a year", "2019", ["2019\u00a0Jones"]],
    ["a surname", "brown", ["2021\u00a0Brown"]],
    ["a title word", "cannabis", ["2023\u00a0Smith"]],
  ])("is searched by %s", (_, text, found) => {
    mount(true);
    expect(names()).toHaveLength(3);

    search(text);

    expect(names()).toEqual(found);
  });

  it("sorts by the paper's year, then name", () => {
    mount(true);
    const header = [...host!.querySelectorAll("th")].find((th) => th.textContent === "Paper")!;

    act(() => header.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    expect(names()).toEqual(["2019\u00a0Jones", "2021\u00a0Brown", "2023\u00a0Smith"]);
  });

  it.each([
    ["a member", true],
    ["a non-member", false],
  ])("opens the paper's drawer from the Screening cell of %s, and opens nothing from a row", (_, member) => {
    mount(member);

    act(() => host!.querySelector("tbody tr")!.querySelectorAll("td")[2].dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(navigate).not.toHaveBeenCalled();

    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label^="Screen 2021\u00a0Brown"]')!.click());
    const opened = navigate.mock.calls[0][0];
    expect(opened.to).toBe("/topics/t1/topic-papers");
    expect(opened.search({ view: "papers" })).toEqual({ view: "papers", paper: "p3" });
  });
});
