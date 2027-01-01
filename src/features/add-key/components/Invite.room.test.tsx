// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Invite } from "./Invite";
import { qrMinWidth, qrModules } from "./QrCode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const link = "https://app.metacensus.example/add-key#a.b.c.d";
const needed = qrMinWidth(qrModules(link)!);

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The invite in a dialog `room` CSS pixels wide. */
function mount(room: number) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(room);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Invite link={link} />));
  return host;
}

describe("Invite in the room a dialog has", () => {
  it("draws the code where a module keeps 3 pixels", () => {
    const html = mount(needed).innerHTML;
    expect(html).toContain("QR code of the link");
    expect(html).not.toContain("too long for a QR code");
  });

  it("shows the link as text, under a line saying so, where a module would fall under 3 pixels", () => {
    const html = mount(needed - 1).innerHTML;
    expect(html).not.toContain("QR code of the link");
    expect(html).toContain(link);
    expect(html).toContain("too long for a QR code");
  });
});
