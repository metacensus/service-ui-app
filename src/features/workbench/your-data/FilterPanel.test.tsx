// @vitest-environment jsdom
import { act, StrictMode, useState } from "react";
import { AnalysisFilter_Operator, type AnalysisSelection } from "@metacensus/library-api";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { yourDataFixture } from "./fixtures";
import { FilterPanel } from "./FilterPanel";
import { SAVE_RULE } from "./save";
import { dataOf, fieldOf, keepsText, labelOf, selectionKeeps, slotFilter, type RunData, type Slot } from "./model";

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

type Mount = { selection?: AnalysisSelection; slot?: Slot; title?: string };

/** Mounts the panel in strict mode, holding its working filter as the editor's parent does. */
const mount = ({ selection = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!, slot = { kind: "clause", clause: "outcome" }, title = "Outcome" }: Mount = {}) => {
  const onDone = vi.fn();
  const opened = slotFilter(selection, slot);
  const worked = vi.fn();
  const Parent = () => {
    const [working, setWorking] = useState(opened);
    return (
      <FilterPanel
        data={data}
        selection={selection}
        slot={slot}
        title={title}
        includeDerived={false}
        opened={opened}
        working={working}
        onWorking={(next) => {
          worked(next);
          setWorking(next);
        }}
        onDone={onDone}
      />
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
  const group = (label: string) => [...host!.querySelectorAll('[role="group"]')].find((g) => g.getAttribute("aria-label") === label) as HTMLElement | undefined;
  /** Presses a value's "is" or "is not". */
  const choose = (label: string, words: "is" | "is not") => act(() => [...group(label)!.querySelectorAll("button")].find((b) => b.textContent === words)!.click());
  const pressed = (label: string) => [...group(label)!.querySelectorAll("button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
  const field = (name: string) => [...host!.querySelectorAll("button[aria-pressed]")].find((b) => b.textContent?.includes(name) && !b.closest("table")) as HTMLElement;
  const rows = () => [...host!.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")!.textContent!.replace(" keeps no rows under the rest of the selection", ""));
  const chips = () => [...host!.querySelectorAll('ul[aria-label="Chosen values"] .mc-chip')].map((c) => c.firstElementChild!.textContent);
  const status = () => host!.querySelector('[role="status"]')!.textContent;
  const done = () => act(() => [...host!.querySelectorAll("button")].find((b) => b.textContent === "Done")!.click());
  return { onDone, worked, done, choose, pressed, group, field, rows, chips, status, selection };
};

describe("the filter panel's saved filter with no operator", () => {
  it("shows each value as is not, which is how the filter acts", () => {
    const saved = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!;
    const { group, pressed } = mount({ selection: { ...saved, outcome: { ...saved.outcome!, operator: AnalysisFilter_Operator.Unspecified } } });
    for (const value of saved.outcome!.values) {
      const label = labelOf(data, fieldOf(data, saved.outcome!.field), value);
      expect(group(label)).toBeDefined();
      expect(pressed(label)).toEqual(["is not"]);
    }
  });
});

describe("the filter panel's Done, in strict mode", () => {
  it("states when it saves, and writes nothing itself as it mounts, chooses or unmounts", () => {
    const { onDone, choose } = mount();
    expect(host!.textContent).toContain(SAVE_RULE);
    choose("response", "is");
    act(() => root!.unmount());
    expect(onDone).not.toHaveBeenCalled();
  });

  it("calls Done once, whatever was chosen", () => {
    const { onDone, done, choose } = mount();
    choose("response", "is");
    done();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("the filter panel's total and its values", () => {
  it("reads the whole selection's count with nothing changed, and what Done would leave once a value is", () => {
    const { status, choose, selection } = mount();
    expect(status()).toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
    choose("response", "is");
    expect(status()).toBe(`${keepsText(selectionKeeps(data, { ...selection, outcome: { ...selection.outcome!, values: ["toxicity", "response"] } }))} · whole selection`);
    expect(status()).not.toBe(`${keepsText(selectionKeeps(data, selection))} · whole selection`);
  });
});

describe("the filter panel's is and is not", () => {
  it("offers each value both, and no checkbox, operator switch, Applies when closed or visible Value head", () => {
    const { group } = mount();
    expect([...group("toxicity")!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["is", "is not"]);
    expect(host!.querySelector('input[type="checkbox"], input[type="radio"]')).toBeNull();
    expect(host!.textContent).not.toMatch(/Keep rows where the value|Applies when closed/);
    expect(host!.querySelector("thead th .sr-only")!.textContent).toBe("Value");
  });

  it("presses a value, changes its stance, and clears it by pressing the pressed one", () => {
    const { choose, pressed } = mount();
    expect(pressed("toxicity")).toEqual(["is"]);
    choose("toxicity", "is not");
    expect(pressed("toxicity")).toEqual(["is not"]);
    choose("toxicity", "is not");
    expect(pressed("toxicity")).toEqual([]);
  });

  it("reports the filter the stances save: In the is values, else NotIn the is not values, else none", () => {
    const { choose, worked } = mount();
    choose("response", "is");
    expect(worked).toHaveBeenLastCalledWith(expect.objectContaining({ operator: AnalysisFilter_Operator.In, values: ["toxicity", "response"] }));
    choose("toxicity", "is not");
    choose("response", "is not");
    expect(worked).toHaveBeenLastCalledWith(expect.objectContaining({ operator: AnalysisFilter_Operator.NotIn, values: ["toxicity", "response"] }));
    choose("toxicity", "is not");
    choose("response", "is not");
    expect(worked).toHaveBeenLastCalledWith(undefined);
  });

  it("shows each chosen value as a chip above the table, which removes it", () => {
    const { choose, chips, pressed } = mount();
    choose("response", "is not");
    expect(chips()).toEqual(["is toxicity", "is not response"]);
    act(() => (host!.querySelector('ul[aria-label="Chosen values"] li:last-child .mc-chip-remove') as HTMLButtonElement).click());
    expect(chips()).toEqual(["is toxicity"]);
    expect(pressed("response")).toEqual([]);
    expect(host!.querySelector('ul[aria-label="Chosen values"]')!.compareDocumentPosition(host!.querySelector("table")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("states the rule at the foot for each state", () => {
    const { choose } = mount();
    const rule = () => [...host!.querySelectorAll("p")].find((p) => /^(Keeps|Leaves out) rows/.test(p.textContent!))!.textContent;
    expect(rule()).toBe("Keeps rows where the value is toxicity.");
    choose("response", "is not");
    expect(rule()).toBe("Keeps rows where the value is toxicity. response is ignored while any value is set to is.");
    choose("toxicity", "is not");
    choose("response", "is not");
    choose("response", "is not");
    expect(rule()).toBe("Leaves out rows where the value is toxicity, response.");
  });
});

describe("the filter panel's counts under the rest of the selection", () => {
  const withRegion = () => ({ ...fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!, filters: [{ field: "region", operator: AnalysisFilter_Operator.In, values: ["EU"], acts: [] }] });

  it("greys a value that keeps no rows, lists it after every value that keeps some, and still sets it", () => {
    const panel = mount({ selection: withRegion(), slot: { kind: "add" }, title: "Add filter" });
    act(() => panel.field("setting").click());
    expect(panel.rows()).toEqual(["inpatient", "outpatient"]);
    const empty = host!.querySelector("tr[data-empty]")!;
    expect(empty.querySelector("td")!.textContent).toContain("outpatient");
    expect(empty.querySelector("td")!.textContent).toContain("keeps no rows under the rest of the selection");
    expect([...empty.querySelectorAll("td")].slice(2).map((td) => td.textContent)).toEqual(["0", "0"]);
    panel.choose("outpatient", "is");
    expect(panel.pressed("outpatient")).toEqual(["is"]);
    expect(host!.querySelector("tr[data-empty]")).not.toBeNull();
  });

  it("lists a value that keeps some ahead of an empty one that comes first in the vocabulary", () => {
    const base = fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection!;
    const selection = { ...base, outcome: { ...base.outcome!, values: ["response"] }, exposure: { ...base.exposure!, field: "exposure", values: ["other"] } };
    const panel = mount({ selection });
    expect(panel.rows()).toEqual(["response", "toxicity"]);
    expect(host!.querySelector("tr[data-empty] td")!.textContent).toContain("toxicity");
  });

  it("keeps a value the run never holds folded", () => {
    const panel = mount();
    expect(panel.rows()).toEqual(["toxicity", "response"]);
    expect(host!.textContent).toContain("Values with no rows are hidden");
  });
});
