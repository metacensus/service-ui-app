// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { partsData } from "./partsFixtures";
import { TallyPicker } from "./TallyPicker";
import type { RunData } from "./model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const mount = (data: RunData, tally: string) => {
  const onChange = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<TallyPicker data={data} tally={tally} onChange={onChange} />));
  return onChange;
};
const button = (name: string) => [...host!.querySelectorAll("button")].find((b) => b.textContent === name)!;

describe("the tally picker", () => {
  it("lists exactly the fields Counts offers, and a pick writes that field", () => {
    const data = { ...partsData(true), countFields: ["alpha_n", "beta_n"] };
    const onChange = mount(data, "");
    expect(host!.querySelector("ul")).toBeNull();
    act(() => button("Total a number").click());
    expect([...host!.querySelectorAll("li button")].map((b) => b.textContent)).toEqual(data.countFields);
    act(() => button("beta_n").click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith("beta_n");
  });

  it("is a picker of those fields once one is chosen, with None at its foot, and None clears it", () => {
    const data = { ...partsData(true), countFields: ["alpha_n", "beta_n"] };
    const onChange = mount(data, "alpha_n");
    const select = host!.querySelector("select")!;
    expect([...select.options].map((o) => o.textContent)).toEqual(["alpha_n", "beta_n", "None"]);
    expect(select.value).toBe("alpha_n");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("");
  });

  it("shows no button when the frame has no number field", () => {
    mount(partsData(), "");
    expect(host!.textContent).toBe("");
  });
});
