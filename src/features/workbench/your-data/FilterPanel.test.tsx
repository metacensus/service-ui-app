// @vitest-environment jsdom
import { act, StrictMode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnalysisFilter_Operator } from "@metacensus/library-api";
import { yourDataFixture } from "./fixtures";
import { FilterPanel } from "./FilterPanel";
import { SAVE_RULE } from "./save";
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

/** Mounts the panel on Outcome in strict mode, holding its working filter as the editor's parent does. */
const mount = (selection = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!) => {
  const onDone = vi.fn();
  const opened = selection.outcome;
  const Parent = () => {
    const [working, setWorking] = useState(opened);
    return (
      <FilterPanel data={data} selection={selection} slot={{ kind: "clause", clause: "outcome" }} title="Outcome" includeDerived={false} opened={opened} working={working} onWorking={setWorking} onDone={onDone} />
    );
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <StrictMode>
        <Parent />
      </StrictMode>,
    ),
  );
  const tick = (label: string) => {
    const box = [...host!.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
    act(() => box.click());
  };
  const status = () => host!.querySelector('[role="status"]')!.textContent;
  const done = () => act(() => [...host!.querySelectorAll("button")].find((b) => b.textContent === "Done")!.click());
  return { onDone, done, tick, status, selection };
};

describe("the filter panel's operator", () => {
  it("shows a saved filter with no operator as is not, which is how it acts", () => {
    const saved = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!;
    mount({ ...saved, outcome: { ...saved.outcome!, operator: AnalysisFilter_Operator.Unspecified } });
    const checked = [...host!.querySelectorAll<HTMLInputElement>('input[name="operator"]')].filter((input) => input.checked);
    expect(checked.map((input) => input.closest("label")?.textContent)).toEqual(["is not"]);
  });
});

describe("the filter panel's Done, in strict mode", () => {
  it("states when it saves, and writes nothing itself as it mounts, ticks or unmounts", () => {
    const { onDone, tick } = mount();
    expect(host!.textContent).toContain(SAVE_RULE);
    tick("response");
    act(() => root!.unmount());
    expect(onDone).not.toHaveBeenCalled();
  });

  it("calls Done once, whatever was ticked", () => {
    const { onDone, done, tick } = mount();
    tick("response");
    done();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("the filter panel's total and its values", () => {
  it("reads the whole selection's count with nothing ticked, and what Done would leave once a value is", () => {
    const { status, tick, selection } = mount();
    expect(status()).toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
    tick("response");
    expect(status()).toBe(`${keepsText(selectionKeeps(data, { ...selection, outcome: { ...selection.outcome!, values: ["toxicity", "response"] } }))} · whole selection`);
    expect(status()).not.toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
  });
});
