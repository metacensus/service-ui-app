// @vitest-environment jsdom
import type { AnalysisSpec } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TOPIC } from "../fake/fixtures";
import { contentOf } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { yourDataFixture } from "./fixtures";
import { dataOf, type RunData } from "./model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));

import YourData from "./YourData";

const fixture = yourDataFixture();
let data: RunData;
let latest: AnalysisSpec;
beforeAll(() => {
  // jsdom has no ResizeObserver, which the library's overlays and tables read.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
  latest = fixture.specs.filter((s) => s.id === "as2").at(-1)!;
});

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const handleOf = (write: SpecHandle["write"]): SpecHandle => ({
  view: { content: contentOf(latest) },
  latest,
  content: contentOf(latest),
  write,
  preview: () => {},
  saving: false,
  notice: undefined,
  isPending: false,
  error: null,
  refetch: () => {},
});

/** Your data under the app's toasts, in strict mode, with its run's data read; `shown` false unmounts the section and
 *  keeps the toasts, as leaving the workbench does. */
const mount = (write: SpecHandle["write"] = vi.fn(() => new Promise<never>(() => {}))) => {
  const spec = handleOf(write);
  const client = new QueryClient();
  const draw = (shown = true) =>
    root!.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <ToastProvider>{shown && <YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={{ fill: () => {}, explain: () => {} }} />}</ToastProvider>
        </QueryClientProvider>
      </StrictMode>,
    );
  useRunData.mockReturnValue({ data, error: null });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => draw());
  const panel = () => document.querySelector('[role="dialog"]');
  const button = (scope: ParentNode, name: RegExp) => [...scope.querySelectorAll("button")].find((b) => name.test(b.textContent ?? ""))!;
  const open = () => {
    act(() => button(host!, /^Outcome/).click());
    expect(panel()).not.toBeNull();
  };
  const tick = (label: string) => {
    const box = [...panel()!.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
    act(() => box.click());
    return box;
  };
  return { write, draw, panel, open, tick, done: () => act(() => button(panel()!, /^Done$/).click()) };
};

describe("Your data's filter panel writes only on Done", () => {
  it("closes on Escape after a tick and leaves the spec as it was", () => {
    const { write, panel, open, tick } = mount();
    open();
    const box = tick("response");
    act(() => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(panel()).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("closes on a click outside after a tick and leaves the spec as it was", () => {
    const { write, panel, open, tick } = mount();
    open();
    tick("response");
    act(() => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      document.body.click();
    });
    expect(panel()).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("writes nothing when the run's data goes undefined mid-edit, or when the section then unmounts", () => {
    const { write, draw, panel, open, tick } = mount();
    open();
    tick("response");
    useRunData.mockReturnValue({ data: undefined, error: new Error("refetch failed") });
    act(() => draw());
    expect(panel()?.textContent).toContain("The data set's fields are not loaded.");
    act(() => draw(false));
    expect(write).not.toHaveBeenCalled();
  });

  it("writes once on Done after a tick", () => {
    const { write, panel, open, tick, done } = mount();
    open();
    tick("response");
    done();
    expect(panel()).toBeNull();
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("a write's failure", () => {
  const failing = () => {
    let fail: (cause: Error) => void = () => {};
    const write = vi.fn(() => new Promise<never>((_, reject) => (fail = reject)));
    return { write, fail: (cause: Error) => act(async () => fail(cause)) };
  };

  it("shows in the section while it is mounted, with no toast", async () => {
    const { write, fail } = failing();
    const { open, tick, done } = mount(write);
    open();
    tick("response");
    done();
    await fail(new Error("offline"));
    expect(host!.textContent).toContain("The change was not saved");
    expect(document.body.textContent?.match(/The change was not saved/g)).toHaveLength(1);
  });

  it("shows as a toast once the section has unmounted", async () => {
    const { write, fail } = failing();
    const { draw, open, tick, done } = mount(write);
    open();
    tick("response");
    done();
    act(() => draw(false));
    expect(document.body.textContent).not.toContain("The change was not saved");
    await fail(new Error("offline"));
    expect(document.body.textContent).toContain("The change was not saved");
  });
});
