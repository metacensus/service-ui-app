import { describe, expect, it } from "vitest";
import { TABLE_STATE_PARAMS } from "@/features/reviewer-workspace/model/returnContext";
import { withoutTableState } from "./DataModeShell";

describe("withoutTableState", () => {
  it("drops every table param and keeps the run and anything else", () => {
    const table = Object.fromEntries(TABLE_STATE_PARAMS.map((key) => [key, "x"]));
    expect(withoutTableState({ ...table, mode: "table", run: "r1", elsewhere: "kept" })).toEqual({
      mode: "table",
      run: "r1",
      elsewhere: "kept",
    });
  });

  it("puts the mode on the table", () => {
    expect(withoutTableState({ run: "r1" })).toEqual({ mode: "table", run: "r1" });
  });
});
