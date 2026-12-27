// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AnalysisSandbox_Kind } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecContent } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { FILTERS_INFO, QUESTION_INFO, armKeeps, armText, type RunData } from "./model";
import { WEIGHT, partsData, partsSelection } from "./partsFixtures";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));
vi.mock("./PapersLine", () => ({ PapersLine: () => null }));

import YourData from "./YourData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const chat = { fill: () => {}, explain: () => {} };
let data: RunData;
let root: Root | undefined;
let host: HTMLElement | undefined;
const write = vi.fn();

beforeEach(() => {
  selection = partsSelection();
  // jsdom has no ResizeObserver, which the library's overlays and tables read.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  data = partsData();
  useRunData.mockReturnValue({ data, error: null });
  write.mockReset();
  write.mockResolvedValue({ kind: "saved" });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

let selection = partsSelection();
const content = (): SpecContent => ({ question: "Which fruit?", selection, plan: [], sandbox: AnalysisSandbox_Kind.Unspecified });

const handle = (): SpecHandle => ({
  view: { content: content() },
  latest: undefined,
  content: content(),
  write,
  preview: () => {},
  saving: false,
  notice: undefined,
  isPending: false,
  error: null,
  refetch: () => {},
});

const element = () => {
  const spec = handle();
  return (
    <ToastProvider>
      <YourData topicId="t1" view={spec.view!} spec={spec} chat={chat} />
    </ToastProvider>
  );
};

const mount = () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(element()));
  const line = (key: string) => host!.querySelector<HTMLButtonElement>(`button[data-part="${key}"]`)!;
  const click = (target: HTMLElement) => act(() => target.click());
  const region = (name: string) => [...host!.querySelectorAll('[role="region"]')].find((r) => r.getAttribute("aria-label") === name) as HTMLElement | undefined;
  const box = (label: string) => host!.querySelector(`[role="group"][aria-label="${label}"] button`) as HTMLButtonElement;
  const chosen = (label: string) => box(label).getAttribute("aria-pressed") === "true";
  const keeping = (button: HTMLElement) => button.querySelector("[data-keeps]")!.textContent;
  const text = (button: HTMLElement) => [...button.querySelectorAll("span")].filter((span) => span.children.length === 0 && !span.hasAttribute("data-keeps")).map((span) => span.textContent).join(" ").trim();
  const escape = () => act(() => void host!.querySelector("h2")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  const rerender = () => act(() => root!.render(element()));
  return { line, click, region, box, chosen, keeping, text, escape, rerender };
};

describe("the parts list", () => {
  it("draws each part as one line in its group, with its name, values and keeps", () => {
    const { line, text, keeping } = mount();
    const groups = Object.fromEntries([...host!.querySelectorAll('[role="group"]')].map((g) => [g.querySelector("h3")!.firstElementChild!.firstElementChild!.textContent, g]));
    expect(Object.keys(groups)).toEqual(["The question", "Filters", "Reading"]);
    const lines = (group: string) => [...groups[group]!.querySelectorAll<HTMLElement>("button[data-part]")].map(text);
    expect(lines("The question")).toEqual(["Outcome ripe", "Exposure Arm A", "Comparator Group 1", "Measure Odds ratio"]);
    expect(lines("Filters")).toEqual(["colour red, green, yellow"]);
    expect(lines("Reading")).toEqual(["Counts Not set", "Values Reported", "Tally Not set"]);
    expect(keeping(line("clause:exposure"))).toBe(armText(armKeeps(data, partsSelection(), "exposure")));
    expect(keeping(line("measure"))).toBe("");
    expect(keeping(line("clause:outcome"))).toBe("");
  });

  it("adds the chosen total to the arm lines and names the field on the Tally line", () => {
    data = partsData(true);
    useRunData.mockReturnValue({ data, error: null });
    selection = { ...partsSelection(), tally: WEIGHT };
    const { line, keeping, text } = mount();
    const exposure = armKeeps(data, selection, "exposure");
    const comparator = armKeeps(data, selection, "comparator");
    expect(exposure.total).toBeGreaterThan(0);
    expect(keeping(line("clause:exposure"))).toBe(armText(exposure, "weight kg"));
    expect(keeping(line("clause:exposure"))).toBe(`${armText(armKeeps(data, partsSelection(), "exposure"))} · ${exposure.total} weight kg`);
    expect(keeping(line("clause:comparator"))).toBe(armText(comparator, "weight kg"));
    expect(text(line("tally"))).toBe("Tally weight kg");
    expect(keeping(line("clause:outcome"))).toBe("");
  });

  it("prints every value of a part, wrapped, and truncates none", () => {
    const { line } = mount();
    expect(line("filter:colour").textContent).toContain("red, green, yellow");
    expect(host!.querySelector(".truncate")).toBeNull();
  });

  it("keeps the figure of one arm under the whole selection, which is not the whole run's", () => {
    const { line, keeping } = mount();
    const exposure = armKeeps(data, partsSelection(), "exposure");
    const comparator = armKeeps(data, partsSelection(), "comparator");
    expect(exposure.rows).toBeGreaterThan(0);
    expect(exposure.rows).toBeLessThan(data.rows.length);
    expect(keeping(line("clause:exposure"))).toBe(armText(exposure));
    expect(keeping(line("clause:comparator"))).toBe(armText(comparator));
    expect(armText(exposure)).not.toBe(armText(comparator));
  });

  it("opens the chosen part's editor beside the list, with no popover, and marks its line", () => {
    const { line, click, region } = mount();
    expect(host!.textContent).toContain("Choose a part to see and change its values.");
    click(line("clause:exposure"));
    expect(region("Edit Exposure")).toBeDefined();
    expect(host!.querySelector(".mc-popover-surface")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(line("clause:exposure").getAttribute("aria-pressed")).toBe("true");
    expect(line("clause:exposure").className).toContain("border-(--wb-agent)");
    expect(line("clause:outcome").getAttribute("aria-pressed")).toBe("false");
  });

  it("stays open on a click outside the editor", () => {
    const { line, click, region } = mount();
    click(line("clause:exposure"));
    // The editor closes only at Done, Escape or a choice elsewhere: not on pointerdown, mousedown or focus leaving it.
    const outside = document.body.appendChild(document.createElement("button"));
    act(() => region("Edit Exposure")!.focus());
    act(() => {
      host!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      host!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      outside.focus();
    });
    outside.remove();
    click(host!);
    expect(region("Edit Exposure")).toBeDefined();
  });

  it("moves the arm lines with a choice before Done, writes nothing until Done, and writes once then", () => {
    const { line, click, box, keeping, region } = mount();
    click(line("clause:exposure"));
    const before = keeping(line("clause:exposure"));
    click(box("Arm B"));
    expect(keeping(line("clause:exposure"))).not.toBe(before);
    expect(keeping(line("clause:exposure"))).toBe(armText(armKeeps(data, { ...partsSelection(), exposure: { ...partsSelection().exposure!, values: ["Arm A", "Arm B"] } }, "exposure")));
    expect(write).not.toHaveBeenCalled();
    click([...host!.querySelectorAll("button")].find((b) => b.textContent === "Done")!);
    expect(write).toHaveBeenCalledTimes(1);
    expect(region("Edit Exposure")).toBeUndefined();
    expect(document.activeElement).toBe(line("clause:exposure"));
  });

  it("discards on Escape and on choosing another part, and when the data set goes", () => {
    const { line, click, box, chosen, escape, region, rerender } = mount();
    click(line("clause:exposure"));
    click(box("Arm B"));
    escape();
    expect(region("Edit Exposure")).toBeUndefined();
    expect(document.activeElement).toBe(line("clause:exposure"));

    click(line("clause:exposure"));
    click(box("Arm B"));
    click(line("clause:comparator"));
    expect(region("Edit Comparator")).toBeDefined();
    click(line("clause:exposure"));
    expect(chosen("Arm A")).toBe(true);
    expect(chosen("Arm B")).toBe(false);

    click(box("Arm B"));
    useRunData.mockReturnValue({ data: undefined, error: null });
    rerender();
    expect(region("Edit Exposure")).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });

  it("puts an info button, named by what it says, in the heading of The question and of Filters", () => {
    mount();
    const headings = [...host!.querySelectorAll("h3")];
    for (const [heading, text] of [
      ["The question", QUESTION_INFO],
      ["Filters", FILTERS_INFO],
    ] as const) {
      const at = headings.find((h) => h.textContent?.startsWith(heading))!;
      expect(at.querySelector("button")!.getAttribute("aria-label")).toBe(text);
    }
    expect(headings.find((h) => h.textContent?.startsWith("Reading"))!.querySelector("button")).toBeNull();
  });

  it("renders the measure, the counts and the values editors inline", () => {
    const { line, click, region } = mount();
    click(line("measure"));
    expect(region("Edit Measure")!.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    click(line("counts"));
    expect(region("Edit Counts")!.textContent).toContain("Save counts");
    click(line("values"));
    expect(region("Edit Values")!.querySelectorAll('input[type="radio"]')).toHaveLength(2);
  });
});
