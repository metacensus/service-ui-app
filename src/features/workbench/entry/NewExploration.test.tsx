// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startContent } from "./model";

const { useDataSets, useCreateSpec, navigate } = vi.hoisted(() => ({ useDataSets: vi.fn(), useCreateSpec: vi.fn(), navigate: vi.fn() }));
vi.mock("./useDataSets", () => ({ useDataSets }));
vi.mock("../spec/useSpec", () => ({ useCreateSpec }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

import NewExploration from "./NewExploration";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dataSet = { runId: "run-1", name: "PLUGS2 run 1", rows: 9, fields: 3, papers: 4, schemaVersion: "s001" };
let root: Root | undefined;
let host: HTMLElement | undefined;
const mutate = vi.fn();

const mount = () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<NewExploration topicId="t1" />));
};
const start = () => [...host!.querySelectorAll("button")].find((b) => b.textContent === "Start")!;
const choose = () => act(() => host!.querySelector<HTMLInputElement>('input[type="radio"]')!.click());

// jsdom has no ResizeObserver, which the library's PageHeader reads.
beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
beforeEach(() => {
  vi.clearAllMocks();
  useDataSets.mockReturnValue({ dataSets: [dataSet], isPending: false, error: undefined, refetch: vi.fn() });
  useCreateSpec.mockReturnValue({ isPending: false, error: null, mutate });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

describe("starting a new exploration", () => {
  it("creates the spec from the data set and sandbox chosen", () => {
    mount();
    choose();
    act(() => start().click());
    expect(mutate).toHaveBeenCalledExactlyOnceWith(startContent(dataSet, "python"), expect.objectContaining({ onSuccess: expect.any(Function) }));
  });

  it("keeps Start disabled, and creates nothing, while the create is pending", () => {
    useCreateSpec.mockReturnValue({ isPending: true, error: null, mutate });
    mount();
    choose();
    expect(start().disabled).toBe(true);
    act(() => start().click());
    expect(mutate).not.toHaveBeenCalled();
  });
});
