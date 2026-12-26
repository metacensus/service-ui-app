// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import ActionControls from "./ActionControls";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;

// The task outlives `onDecide` here, as it does while the next task loads.
const mount = (onDecide: () => Promise<unknown>) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<ActionControls itemKey="k1" state="open" ready cell={null} onDecide={onDecide} />));
};

describe("ActionControls", () => {
  it("does not hand focus to the button of the form Confirm closed", async () => {
    let settle!: () => void;
    mount(() => new Promise<void>((resolve) => (settle = resolve)));
    act(() => button("Reject").click());
    act(() => button("Confirm").focus());
    act(() => button("Confirm").click());
    await act(async () => settle());
    expect(document.activeElement).not.toBe(button("Reject"));
  });
});
