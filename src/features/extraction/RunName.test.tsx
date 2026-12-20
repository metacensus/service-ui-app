import type { Run } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import runJson from "./testdata/Run.json";

const { useSelectedRun } = vi.hoisted(() => ({ useSelectedRun: vi.fn() }));
vi.mock("./runQueries", () => ({ useSelectedRun }));

import { RunName } from "./RunName";
import { runLabel } from "./runModel";

const run = runJson as unknown as Run;

describe("RunName", () => {
  beforeEach(() => vi.resetAllMocks());

  it("names the run it reads as the run picker does", () => {
    useSelectedRun.mockReturnValue({ data: run });
    const html = renderToStaticMarkup(<RunName topicId="t1" />);
    expect(html).toContain(runLabel(run));
    expect(html).toContain("synthetic-workshop");
  });

  it("shows nothing without a run", () => {
    useSelectedRun.mockReturnValue({ data: null });
    expect(renderToStaticMarkup(<RunName topicId="t1" />)).toBe("");
  });
});

describe("runLabel", () => {
  it("is the name, then the day and time it was recorded", () => {
    expect(runLabel(run)).toMatch(/^synthetic-workshop, .*2026/);
  });

  it("is the bare name when it has no recorded time", () => {
    expect(runLabel({ ...run, recorded: undefined })).toBe("synthetic-workshop");
  });

  it("keeps an archive path as its name", () => {
    expect(runLabel({ ...run, name: "archive/2026/x", recorded: undefined })).toBe("archive/2026/x");
  });
});
