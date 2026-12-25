import type { AnalysisComparability, AnalysisCounts, RunFrame_Entity } from "@metacensus/library-api";
import type { SpecContent, SpecPatch } from "./model";

/** A field the contract lets hold a count. */
const isCount = ({ type }: { type: string }) => type === "integer" || type === "quantity";

/** The fields a selection can name as its counts: each integer or quantity field of the frame, each name once. */
export const countFieldsOf = (entities: RunFrame_Entity[]): string[] => [
  ...new Set(entities.flatMap((entity) => entity.fields.filter(isCount).map((field) => field.name))),
];

/** What the counts check reads of a run: each row's entity, and each field's entity and type. */
type CountsData = {
  rows: { key: string; entity: string }[];
  fields: { name: string; entity: string; type: string }[];
};

/** Why the API refuses a study for a selection's counts. `rows` says whether both arm rows fail, or one; `held` names
 *  the count fields of the first arm row's entity that lacks the field. */
export type MisfitReason =
  | { kind: "missing"; field: string; rows: "both" | "one"; held: string[] }
  | { kind: "notCount"; field: string; rows: "both" | "one" }
  | { kind: "oneRow" }
  | { kind: "twoRows" };

type Misfit = { paperId: string; leftOut: boolean; reason: MisfitReason };

type Study = AnalysisComparability["studies"][number];

/** Each study of `comparability`, left out or not, that the API refuses for `counts`: under counts, one that names a
 *  single row, or whose arm rows' own entities do not hold each count field as a count; without counts, one that names
 *  arm rows. A study whose arm row the run does not hold is not listed: its entity cannot be read. */
export function countsMisfits(data: CountsData, comparability: AnalysisComparability | undefined, counts: AnalysisCounts | undefined): Misfit[] {
  const entityOf = new Map(data.rows.map((row) => [row.key, row.entity]));
  const reasonOf = (study: Study): MisfitReason | undefined => {
    if (!counts) return study.exposedRowId || study.comparatorRowId ? { kind: "twoRows" } : undefined;
    if (study.rowId || !study.exposedRowId || !study.comparatorRowId) return { kind: "oneRow" };
    const entities = [entityOf.get(study.exposedRowId), entityOf.get(study.comparatorRowId)];
    if (entities.includes(undefined)) return undefined;
    for (const name of [counts.events, counts.total]) {
      const found = entities.map((entity) => data.fields.find((field) => field.name === name && field.entity === entity));
      const rows = (failing: unknown[]) => (failing.length === 2 ? "both" : "one");
      const missing = found.filter((field) => !field);
      if (missing.length > 0) {
        const lacking = entities[found.indexOf(undefined)];
        const held = data.fields.filter((field) => field.entity === lacking && isCount(field)).map((field) => field.name);
        return { kind: "missing", field: name, rows: rows(missing), held };
      }
      const notCount = found.filter((field) => !isCount(field!));
      if (notCount.length > 0) return { kind: "notCount", field: name, rows: rows(notCount) };
    }
    return undefined;
  };
  const left = new Set((comparability?.exclusions ?? []).map((exclusion) => exclusion.paperId));
  return (comparability?.studies ?? []).flatMap((study) => {
    const reason = reasonOf(study);
    return reason ? [{ paperId: study.paperId, leftOut: left.has(study.paperId), reason }] : [];
  });
}

/** What saving `counts` writes over `content`, the content the write applies to: the selection's counts, and the
 *  spec's studies and exclusions without the papers `removed` names. Overlaps stay. */
export function countsChange(content: SpecContent, counts: AnalysisCounts | undefined, removed: string[]): SpecPatch {
  const kept = <T extends { paperId: string }>(items: T[] = []) => items.filter((item) => !removed.includes(item.paperId));
  return {
    selection: { counts },
    ...(removed.length > 0 ? { comparability: { studies: kept(content.comparability?.studies), exclusions: kept(content.comparability?.exclusions) } } : {}),
  };
}
