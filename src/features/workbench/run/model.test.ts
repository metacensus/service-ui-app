import { describe, expect, it } from "vitest";
import { SPEC, computedCountsFixture } from "../your-data/computedFixtures";
import { heldOf } from "./model";

const counted = computedCountsFixture({ mode: "stated" }).specs.find((spec) => spec.id === SPEC)!;
const comparability = counted.comparability!;
const overlap = (droppedPaperId: string) => ({ keptPaperId: "p3", droppedPaperId, why: "", acts: [] });

describe("what holds a revision from a run", () => {
  it("is nothing while it has steps, counts and a study left in", () => {
    expect(heldOf(counted)).toEqual([]);
  });

  it("is its plan when the plan has no steps", () => {
    expect(heldOf({ ...counted, plan: [] })).toEqual(["steps"]);
  });

  it("is the studies when the spec names none", () => {
    expect(heldOf({ ...counted, comparability: { ...comparability, studies: [], exclusions: [] } })).toEqual(["studies"]);
  });

  it("is the studies left out when every one the spec names is excluded or dropped for an overlap", () => {
    const exclusions = comparability.studies.map(({ paperId }) => ({ paperId, why: "", acts: [] }));
    expect(heldOf({ ...counted, comparability: { ...comparability, exclusions } })).toEqual(["left out"]);
    expect(heldOf({ ...counted, comparability: { ...comparability, overlaps: [overlap("p1"), overlap("p2"), overlap("p5")] } })).toEqual(["left out"]);
    expect(heldOf({ ...counted, comparability: { ...comparability, overlaps: [overlap("p1"), overlap("p2")] } })).toEqual([]);
  });

  it("is the counts when they are unset or either field is empty", () => {
    const selection = counted.selection!;
    expect(heldOf({ ...counted, selection: { ...selection, counts: undefined } })).toEqual(["counts"]);
    expect(heldOf({ ...counted, selection: { ...selection, counts: { events: "n_events", total: "" } } })).toEqual(["counts"]);
  });

  it("names every reason at once", () => {
    expect(heldOf({ ...counted, plan: [], comparability: undefined, selection: undefined })).toEqual(["steps", "studies", "counts"]);
  });
});
