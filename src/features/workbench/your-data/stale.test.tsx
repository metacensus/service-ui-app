// @vitest-environment jsdom
import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSpec } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TOPIC } from "../fake/fixtures";
import { applyPatch, contentOf, type SpecContent, type SpecPatch } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { yourDataFixture } from "./fixtures";
import { dataOf, staleAlert, staleOf, type RunData } from "./model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));

import YourData from "./YourData";

const fixture = yourDataFixture();
let data: RunData;
let base: AnalysisSpec;
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
  base = fixture.specs.filter((s) => s.id === "as2").at(-1)!;
});

const keeps = (field: string): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values: ["x"], acts: [] });
const heldField = (name: string) => data.fields.find((field) => field.name === name)!.name;

/** The spec with its selection changed. */
const specOf = (change: Partial<NonNullable<AnalysisSpec["selection"]>>): AnalysisSpec => ({ ...base, selection: { ...base.selection!, ...change } });

describe("staleOf", () => {
  it("finds nothing in a selection whose fields the frame holds, or before the frame is read", () => {
    expect(staleOf(data, base.selection)).toEqual([]);
    expect(staleOf(undefined, specOf({ outcome: keeps("absent_a") }).selection)).toEqual([]);
  });

  it("names a clause, a filter and a counts field the frame lacks, in the order the section shows them", () => {
    const selection = specOf({
      exposure: keeps("absent_a"),
      filters: [keeps(heldField("setting")), keeps("absent_b")],
      counts: { events: "absent_c", total: heldField("outcome") },
    }).selection;
    expect(staleOf(data, selection)).toEqual([
      { kind: "clause", clause: "exposure", field: "absent_a" },
      { kind: "filter", field: "absent_b" },
      { kind: "counts", role: "events", field: "absent_c" },
    ]);
  });

  it("words which part names each field and what to do", () => {
    expect(staleAlert([{ kind: "clause", clause: "outcome", field: "absent_a" }])).toBe(
      "Outcome names “absent_a”, which this run no longer holds. No change to this analysis saves until it is replaced or removed.",
    );
    expect(
      staleAlert([
        { kind: "filter", field: "absent_b" },
        { kind: "counts", role: "total", field: "absent_c" },
      ]),
    ).toBe(
      "A filter names “absent_b” and the total count names “absent_c”, which this run no longer holds. No change to this analysis saves until each is replaced or removed.",
    );
  });
});

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const mount = (spec: AnalysisSpec) => {
  const write = vi.fn<SpecHandle["write"]>(() => Promise.resolve({ kind: "saved" } as never));
  const handle: SpecHandle = {
    view: { content: contentOf(spec) },
    latest: spec,
    content: contentOf(spec),
    write,
    preview: () => {},
    saving: false,
    notice: undefined,
    isPending: false,
    error: null,
    refetch: () => {},
  };
  useRunData.mockReturnValue({ data, error: null });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <YourData topicId={TOPIC} view={handle.view!} spec={handle} chat={{ fill: () => {}, explain: () => {} }} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  /** What the member's one save leaves of the content it was written over. */
  const saved = (): SpecContent => {
    const content = handle.content!;
    const patch = (write.mock.calls[0]![0] as (content: SpecContent) => SpecPatch)(content);
    return applyPatch(content, patch);
  };
  return { write, saved, text: () => host!.textContent ?? "", remove: () => [...host!.querySelectorAll("button")].find((b) => /^Remove (it|them)$/.test(b.textContent ?? "")) };
};

describe("Your data holding a field the run no longer has", () => {
  it("says nothing of a selection the frame holds", () => {
    const view = mount(base);
    expect(view.text()).not.toContain("no longer holds");
    expect(view.remove()).toBeUndefined();
  });

  it("names a clause and removes it in one save", () => {
    const view = mount(specOf({ outcome: keeps("absent_a") }));
    expect(view.text()).toContain("Outcome names “absent a”, which this run no longer holds.");
    act(() => view.remove()!.click());
    expect(view.write).toHaveBeenCalledTimes(1);
    expect(view.saved().selection!.outcome).toBeUndefined();
    expect(view.saved().selection!.exposure).toEqual(base.selection!.exposure);
  });

  it("names a filter and removes it in one save, keeping the filters the frame holds", () => {
    const kept = keeps(heldField("setting"));
    const view = mount(specOf({ filters: [kept, keeps("absent_b")] }));
    expect(view.text()).toContain("A filter names “absent b”, which this run no longer holds.");
    act(() => view.remove()!.click());
    expect(view.write).toHaveBeenCalledTimes(1);
    expect(view.saved().selection!.filters).toEqual([kept]);
  });

  it("names a counts field and removes the counts in one save", () => {
    const view = mount(specOf({ counts: { events: heldField("outcome"), total: "absent_c" } }));
    expect(view.text()).toContain("The total count names “absent c”, which this run no longer holds.");
    act(() => view.remove()!.click());
    expect(view.write).toHaveBeenCalledTimes(1);
    expect(view.saved().selection!.counts).toBeUndefined();
  });

  it("removes every stale field in the same save", () => {
    const view = mount(specOf({ comparator: keeps("absent_a"), filters: [keeps("absent_b")], counts: { events: "absent_c", total: "absent_d" } }));
    expect(view.text()).toContain("each is replaced or removed");
    act(() => view.remove()!.click());
    expect(view.write).toHaveBeenCalledTimes(1);
    const { selection } = view.saved();
    expect([selection!.comparator, selection!.filters, selection!.counts]).toEqual([undefined, [], undefined]);
  });
});
