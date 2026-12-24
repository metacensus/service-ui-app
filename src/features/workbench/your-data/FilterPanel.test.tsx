// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
  const tick = (label: string) => {
    const box = [...host!.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
    act(() => box.click());
  };
  const status = () => host!.querySelector('[role="status"]')!.textContent;
  const labels = () => [...host!.querySelectorAll("table label")].map((l) => l.textContent);
  const button = (name: RegExp) => [...host!.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
  const search = (text: string) => {
    const input = host!.querySelector("input[type=search]") as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  return { onCommit, close, tick, status, labels, button, search, selection };
};

describe("the filter panel's write on close, in strict mode", () => {
  it("writes nothing as it mounts, which strict mode rehearses by unmounting it once", () => {
    const { onCommit } = mount();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("writes nothing when it closes unchanged, or when a tick is undone", () => {
    const { onCommit, close, tick } = mount();
    tick("response");
    tick("response");
    close();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("writes once when it closes after a tick, with the filter it opened on", () => {
    const { onCommit, close, tick } = mount();
    tick("response");
    expect(onCommit).not.toHaveBeenCalled();
    close();
    expect(onCommit).toHaveBeenCalledTimes(1);
    const [opened, working] = onCommit.mock.calls[0]!;
    expect(opened.values).toEqual(["toxicity"]);
    expect(working.values).toEqual(["toxicity", "response"]);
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

  it("hides a value with no rows behind Show 1, lists it in its place, and keeps a ticked one when hidden again", () => {
    const { labels, button, tick } = mount();
    expect(labels()).toEqual(["toxicity", "response"]);
    const show = button(/^Show 1 value with no rows$/)!;
    expect(show.getAttribute("aria-expanded")).toBe("false");
    act(() => show.click());
    expect(labels()).toEqual(["toxicity", "response", "survival"]);
    expect(button(/^Hide 1 value with no rows$/)!.getAttribute("aria-expanded")).toBe("true");
    tick("survival");
    act(() => button(/^Hide 1 value with no rows$/)?.click());
    expect(labels()).toEqual(["toxicity", "response", "survival"]);
    expect(button(/value with no rows$/)).toBeUndefined();
  });

  it("lists a value with no rows that a search matches, with nothing hidden", () => {
    const { labels, button, search } = mount();
    search("surv");
    expect(labels()).toEqual(["toxicity", "response", "survival"]);
    expect(button(/value with no rows$/)).toBeUndefined();
  });
});
