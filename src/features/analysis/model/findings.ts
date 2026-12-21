import type { ForestRow } from "@metacensus/library-ui";
import { cellSubject, cellText, newestFirst } from "@/features/extraction";
import {
  Provenance_Act,
  Value_Kind,
  type Judgment,
  type Result,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type RunFrame_Entity,
  type Value,
} from "@metacensus/library-api";

/** The run-wide review set is a run's last write, so a run holding it is finished. */
const isFinished = (sets: readonly ReviewSet[]) => sets.some((s) => s.paperId === "");

type FinishedRun = { run: Run; sets: ReviewSet[] };

export async function latestFinished(
  runs: readonly Run[],
  readSets: (runId: string) => Promise<ReviewSet[]>,
): Promise<FinishedRun | null> {
  for (const run of newestFirst(runs)) {
    const sets = await readSets(run.id);
    if (isFinished(sets)) return { run, sets };
  }
  return null;
}

/** A run amends its schema forward, so its latest frame resolves every result's fields. */
export const frameEntities = (run: Run): RunFrame_Entity[] => run.frames.at(-1)?.entities ?? [];

const NUMERIC = new Set(["number", "integer", "quantity"]);

export const numericFields = (entities: readonly RunFrame_Entity[], entity: string) =>
  (entities.find((e) => e.name === entity)?.fields ?? []).filter((f) => NUMERIC.has(f.type)).map((f) => f.name);

export type EffectFields = { entity: string; estimate: string; lower: string; upper: string };

export type Agreement = {
  covering: Map<string, ReviewItem[]>;
  latest: Map<string, Judgment>;
};

/** `judgments` oldest first, as the API lists them. */
export function agreement(sets: readonly ReviewSet[], judgments: readonly Judgment[]): Agreement {
  const covering = new Map<string, ReviewItem[]>();
  for (const item of sets.flatMap((s) => s.reviewItems))
    for (const { rowKey, field } of item.covers) {
      const key = cellSubject(rowKey, field);
      covering.set(key, [...(covering.get(key) ?? []), item]);
    }
  const latest = new Map<string, Judgment>();
  for (const j of judgments) latest.set(j.itemKey, j);
  return { covering, latest };
}

type Withheld = "missing" | "rejected" | "unsettled";

/** The cell's values as its judgments leave them: a `conflict` item no one has judged withholds them, a rejection withdraws them, a correction replaces them. */
export function settled(
  { covering, latest }: Agreement,
  rowKey: string,
  field: string,
  values: readonly Value[],
): Value[] | Withheld {
  let kept: readonly Value[] = values;
  for (const item of covering.get(cellSubject(rowKey, field)) ?? []) {
    const judgment = latest.get(item.key);
    switch (judgment?.acts[0]?.act) {
      case Provenance_Act.Rejected:
        return "rejected";
      case Provenance_Act.Corrected:
        kept = judgment.corrected;
        break;
      case undefined:
        if (item.kind === "conflict") return "unsettled";
    }
  }
  return [...kept];
}

const finite = (text: string | undefined) => {
  const n = text ? Number(text) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** A value as a number; a bound also reads a printed range's own end, so one interval field can serve as both. */
export function numberOf(value: Value | undefined, bound?: "lower" | "upper"): number | undefined {
  if (value?.kind === Value_Kind.Number) return finite(value.number);
  if (value?.kind !== Value_Kind.Quantity) return undefined;
  const q = value.quantity;
  return finite(q?.value) ?? (bound ? finite(q?.[bound]?.value) : undefined);
}

export type Unread = "failed" | "unreadable";

/** Why a paper has no result to read, in the plot's list and under the paper's heading alike. */
export const UNREAD: Record<Unread, string> = {
  failed: "The run could not read it.",
  unreadable: "Its results could not be loaded.",
};

export type PaperResult = { paperId: string; name: string; result: Result | undefined; unread?: Unread };

export type LeftOut = { key: string; label: string; reason: Unread | "no-row" | Withheld; field?: string };

export type Effects = { rows: ForestRow[]; leftOut: LeftOut[] };

/** A row is drawn only where every picked cell holds a settled number. Several rows of one paper are told apart by the entity's `key` fields, else by their order. */
export function effects(
  papers: readonly PaperResult[],
  fields: EffectFields,
  agreed: Agreement,
  keyFields: readonly string[],
): Effects {
  const out: Effects = { rows: [], leftOut: [] };
  for (const { paperId, name, result, unread } of papers) {
    const rows = (result?.rows ?? []).filter((r) => r.entity === fields.entity);
    if (rows.length === 0) out.leftOut.push({ key: paperId, label: name, reason: unread ?? "no-row" });
    rows.forEach((row, i) => {
      const keyed = keyFields.flatMap((k) => row.cells.filter((c) => c.field === k).map(cellText)).filter(Boolean);
      const label = rows.length > 1 ? `${name}, ${keyed.length > 0 ? keyed.join(", ") : `row ${i + 1}`}` : name;
      const read = (field: string, bound?: "lower" | "upper") => {
        const values = settled(agreed, row.key, field, row.cells.find((c) => c.field === field)?.values ?? []);
        if (typeof values === "string") return values;
        return numberOf(values[0], bound) ?? "missing";
      };
      const picked = [
        [fields.estimate, read(fields.estimate)],
        [fields.lower, read(fields.lower, "lower")],
        [fields.upper, read(fields.upper, "upper")],
      ] as const;
      const withheld =
        picked.find(([, v]) => v === "unsettled") ??
        picked.find(([, v]) => v === "rejected") ??
        picked.find(([, v]) => typeof v === "string");
      if (withheld) {
        out.leftOut.push({ key: row.key, label, reason: withheld[1] as Withheld, field: withheld[0] });
        return;
      }
      const [estimate, low, high] = picked.map(([, v]) => v as number);
      out.rows.push({ key: row.key, label, estimate, low, high });
    });
  }
  return out;
}
