// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CountsPicker } from "./CountsPicker";
import { COUNT_TITLES, SPEC } from "./derivedFixtures";
import { countsFixture } from "./countsFixtures";
import { yourDataFixture } from "./fixtures";
import { dataOf } from "./model";

vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), (id) => COUNT_TITLES[id as keyof typeof COUNT_TITLES] ?? id),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

const mount = (ui: React.ReactElement) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(ui));
};

const select = (id: string) => host!.querySelector<HTMLSelectElement>(`#${id}`)!;
const choose = (id: string, value: string) =>
  act(() => {
    const field = select(id);
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
const button = (name: string) => [...host!.querySelectorAll("button")].find((b) => b.textContent === name)!;

describe("the counts picker, by clicks", () => {
  it("saves the two fields the member picks, whatever their names, with no study removed", () => {
    const fixture = yourDataFixture(undefined, ["x1", "überlebt", "stichprobe"]);
    const data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
    const onSave = vi.fn(() => Promise.resolve());
    mount(<CountsPicker data={data} counts={undefined} comparability={undefined} topicId="t1" onSave={onSave} />);
    expect(select("counts-events").value).toBe("");
    expect(button("Save counts").disabled).toBe(true);
    choose("counts-events", "überlebt");
    choose("counts-total", "stichprobe");
    act(() => button("Save counts").click());
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ events: "überlebt", total: "stichprobe" }, []);
  });

  it("names each study the draft can't read, says why, and offers to remove them", () => {
    const fixture = countsFixture();
    const run = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
    const spec = fixture.specs.filter((s) => s.id === SPEC).at(-1)!;
    const studies = spec.comparability!.studies.map((study) => (study.paperId === "p6" ? { ...study, rowId: study.exposedRowId, exposedRowId: "", comparatorRowId: "" } : study));
    mount(<CountsPicker data={run} counts={undefined} comparability={{ ...spec.comparability!, studies }} topicId="t1" onSave={() => Promise.resolve()} />);
    choose("counts-events", "n_events");
    choose("counts-total", "n_total");
    const markup = host!.innerHTML;
    expect(markup).toContain('role="alert"');
    expect(host!.textContent).toContain("1 study can't be read with these counts:");
    expect(host!.textContent).toContain("A cohort report: it names one row, and counts are read from two, one for each group.");
    expect(host!.textContent).toContain(
      "Remove these studies from the spec, or ask the agent to choose their rows again. The agent can propose a removed study again. Counts stay not set until you do.",
    );
    expect(button("Save counts").disabled).toBe(true);
    expect(button("Remove 1 study and save counts")).toBeDefined();
  });
});
