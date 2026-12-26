// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnalysisFilter_Operator } from "@metacensus/library-api";
import { yourDataFixture } from "./fixtures";
import { FilterPanel } from "./FilterPanel";
import { dataOf, keepsText, selectionKeeps, type RunData } from "./model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = yourDataFixture();
let data: RunData;
beforeAll(() => {
  data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
});

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

/** Mounts the panel on Outcome in strict mode, as development builds do, the way a popover mounts its content. */
const mount = (selection = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!) => {
  const onCommit = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <StrictMode>
        <FilterPanel data={data} selection={selection} slot={{ kind: "clause", clause: "outcome" }} title="Outcome" includeDerived={false} onCommit={onCommit} close={() => {}} />
      </StrictMode>,
    ),
  );
  const close = () => act(() => root!.unmount());
  const done = () => act(() => [...host!.querySelectorAll("button")].find((b) => b.textContent === "Done")!.click());
  const tick = (label: string) => {
    const box = [...host!.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
    act(() => box.click());
  };
  const status = () => host!.querySelector('[role="status"]')!.textContent;
  return { onCommit, close, done, tick, status, selection };
};

describe("the filter panel's operator", () => {
  it("shows a saved filter with no operator as is not, which is how it acts", () => {
    const saved = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!;
    mount({ ...saved, outcome: { ...saved.outcome!, operator: AnalysisFilter_Operator.Unspecified } });
    const checked = [...host!.querySelectorAll<HTMLInputElement>('input[name="operator"]')].filter((input) => input.checked);
    expect(checked.map((input) => input.closest("label")?.textContent)).toEqual(["is not"]);
  });
});

describe("the filter panel's write on Done, in strict mode", () => {
  it("writes nothing as it mounts, which strict mode rehearses by unmounting it once", () => {
    const { onCommit } = mount();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("writes nothing on Done unchanged", () => {
    const { onCommit, done } = mount();
    done();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("writes nothing on Done when a tick is undone", () => {
    const { onCommit, done, tick } = mount();
    tick("response");
    tick("response");
    done();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("writes once on Done after a tick, with the filter it opened on", () => {
    const { onCommit, done, close, tick } = mount();
    tick("response");
    expect(onCommit).not.toHaveBeenCalled();
    done();
    close();
    expect(onCommit).toHaveBeenCalledTimes(1);
    const [opened, working] = onCommit.mock.calls[0]!;
    expect(opened.values).toEqual(["toxicity"]);
    expect(working.values).toEqual(["toxicity", "response"]);
  });

  it("writes nothing when it unmounts after a tick without Done", () => {
    const { onCommit, close, tick } = mount();
    tick("response");
    close();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("the filter panel's total and its values", () => {
  it("reads the whole selection's count with nothing ticked, and what the close would leave once a value is", () => {
    const { status, tick, selection } = mount();
    expect(status()).toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
    tick("response");
    expect(status()).toBe(`${keepsText(selectionKeeps(data, { ...selection, outcome: { ...selection.outcome!, values: ["toxicity", "response"] } }))} · whole selection`);
    expect(status()).not.toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
  });
});
