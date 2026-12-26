// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REASON_IDLE_MS, ReasonField } from "./Criterion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  vi.useRealTimers();
});

const mount = () => {
  const onChange = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <StrictMode>
        <ReasonField id="r" of="Changed response" asks required={false} value="" onChange={onChange} />
      </StrictMode>,
    ),
  );
  const area = host.querySelector("textarea")!;
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
  return { onChange, area, type };
};

describe("ReasonField", () => {
  it("names what the reason is for", () => {
    const { area } = mount();
    expect(host!.querySelector(`label[for="${area.id}"]`)?.textContent).toBe("Reason for Changed response (optional)");
  });

  it("saves after a pause in typing, once", () => {
    const { onChange, type } = mount();
    type("Because");
    expect(onChange).toHaveBeenLastCalledWith("Because", false);
    act(() => vi.advanceTimersByTime(REASON_IDLE_MS - 1));
    expect(onChange).not.toHaveBeenCalledWith("Because", true);
    type("Because of Table 2");
    act(() => vi.advanceTimersByTime(REASON_IDLE_MS - 1));
    expect(onChange).not.toHaveBeenCalledWith("Because of Table 2", true);
    act(() => vi.advanceTimersByTime(1));
    expect(onChange).toHaveBeenLastCalledWith("Because of Table 2", true);
    act(() => vi.advanceTimersByTime(REASON_IDLE_MS * 2));
    expect(onChange.mock.calls.filter(([, save]) => save)).toHaveLength(1);
  });

  it("saves on pagehide", () => {
    const { onChange, type } = mount();
    type("Typed, then closed");
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(onChange).toHaveBeenLastCalledWith("Typed, then closed", true);
  });

  it("saves on blur, and saves nothing it was not changed to", () => {
    const { onChange, area, type } = mount();
    act(() => void area.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(onChange).not.toHaveBeenCalled();
    type("Left the field");
    act(() => void area.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(onChange).toHaveBeenLastCalledWith("Left the field", true);
  });
});
