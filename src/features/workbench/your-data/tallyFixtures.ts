import { Value_Kind } from "@metacensus/library-api";
import type { Fixture } from "../fake/fixtures";
import { yourDataFixture } from "./fixtures";

/** The number field of `tallyFixture`. */
export const HEADS = "heads";

/** `yourDataFixture` with a number field, `HEADS`, held by each row of the current schema: the first row holds 10, the
 *  second 20, and so on; the row that holds none is the last. */
export const tallyFixture = (): Fixture => {
  const base = yourDataFixture(undefined, [HEADS]);
  let at = 0;
  return {
    ...base,
    results: base.results.map((result) => ({
      ...result,
      rows: result.rows.map((row, i, rows) => {
        at += 1;
        const last = result.schemaVersion === "s001" && i === rows.length - 1 && result.paperId === "paper-3";
        return last || result.schemaVersion !== "s001"
          ? row
          : { ...row, cells: [...row.cells, { field: HEADS, values: [{ kind: Value_Kind.Number, text: "", number: String(at * 10), flag: false, missing: "" }], evidenceKeys: [], derivations: [] }] };
      }),
    })),
  };
};
