import { Value_Kind } from "@metacensus/library-api";
import type { RunTerms } from "@metacensus/library-ui";
import {
  dataWorkspaceFieldStatusTargets,
  dataWorkspaceFieldValue,
  dataWorkspaceHasPopulatedValue,
  dataWorkspaceRowMatchesField,
  type DataWorkspaceStatusFilter,
} from "@/features/reviewer-workspace/model/dataWorkspace";
import { emptyText } from "@/features/reviewer-workspace/model/display";
import type { RowReviewState } from "@/features/reviewer-workspace/model/rowStatus";
import type { Row } from "@/features/reviewer-workspace/types";

/* ------------------------------------------------------------------ values */

/** A field's values in the run's terms, comma-joined; what a value that holds nothing says where it holds none. */
export function displayText(terms: RunTerms, row: Row, field: string): string {
  const values = row.values[field];
  if (values && values.length > 0 && dataWorkspaceHasPopulatedValue(dataWorkspaceFieldValue(row, field)))
    return values.map((value) => terms.value(value)).join(", ");
  const identity = row.identity[field];
  if (identity !== undefined && identity !== null) return String(identity);
  return emptyText(terms, row.provenance[field]);
}

/** Why a field holds no value, in the run's terms; empty where the cell records no reason. */
export function missingText(terms: RunTerms, row: Row, field: string): string {
  const missing = row.values[field]?.find((value) => value.kind === Value_Kind.Missing);
  return missing ? terms.value(missing) : "";
}

/** Table text: missing values say so in the table's own voice. */
export function tableCellText(terms: RunTerms, row: Row, field: string): string {
  if (dataWorkspaceHasPopulatedValue(dataWorkspaceFieldValue(row, field))) return displayText(terms, row, field);
  return row.provenance[field]?.extraction_certainty === "abstained"
    ? `${terms.certainty("Missing")} — not recoverable from source`
    : terms.certainty("");
}

export function isPopulated(row: Row, field: string): boolean {
  return dataWorkspaceHasPopulatedValue(dataWorkspaceFieldValue(row, field));
}

export function hasProvenance(row: Row, field: string): boolean {
  return Boolean(row.provenance[field]);
}

/* ----------------------------------------------------------------- fields */

export function allFieldNames(rows: Row[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const field of Object.keys(row.identity)) {
      if (!seen.has(field)) {
        seen.add(field);
        names.push(field);
      }
    }
    for (const field of Object.keys(row.fields)) {
      if (!seen.has(field)) {
        seen.add(field);
        names.push(field);
      }
    }
  }
  return names;
}

/* -------------------------------------------------------------- searching */

/** What a cell stores, as text to search. */
const storedText = (value: unknown): string => [value].flat().filter((part) => part !== null && typeof part !== "object").join(", ");

/**
 * Literal matching over what a value stores and what the tree shows of it: the
 * case-insensitive query must be a substring of its stored text or of its text
 * in the run's terms. Field names are never searched.
 */
export function rowMatchesQuery(terms: RunTerms, row: Row, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const hit = (text: string | undefined) => Boolean(text && text.toLowerCase().includes(needle));
  if (Object.values(row.identity).some((value) => hit(storedText(value)))) return true;
  return Object.keys(row.fields).some(
    (field) => isPopulated(row, field) && (hit(storedText(row.fields[field])) || hit(displayText(terms, row, field)))
  );
}

/**
 * Row indexes passing search plus the Field and Review-status filters,
 * composed exactly as the mock-up workspace drives them. The tree is always
 * built from the complete row set — this only narrows what is displayed.
 */
export function matchedRowIndexes(
  terms: RunTerms,
  rows: Row[],
  filters: {
    query: string;
    fieldFilter: string;
    statusFilter: DataWorkspaceStatusFilter;
  },
  reviewStateOf: (rowIndex: number, field: string) => RowReviewState
): Set<number> {
  const matched = new Set<number>();
  for (const row of rows) {
    if (!rowMatchesQuery(terms, row, filters.query)) continue;
    if (!dataWorkspaceRowMatchesField(row, filters.fieldFilter)) continue;
    if (filters.statusFilter !== "all") {
      const targets = dataWorkspaceFieldStatusTargets(row, filters.fieldFilter);
      const hit = targets.some(
        (field) => reviewStateOf(row.row_index, field) === filters.statusFilter
      );
      if (!hit) continue;
    }
    matched.add(row.row_index);
  }
  return matched;
}

/* ---------------------------------------------------------- shared sources */

export type SharedSource = {
  quote: string;
  location: string;
  source: NonNullable<Row["provenance"][string]>["sources"][number];
  rowIndexes: number[];
};

/**
 * Distinct recorded sources behind one value that several rows share. A shared
 * value is evidenced by every row that carries it, so the panel lists the
 * distinct sources and how many findings each covers rather than presenting
 * one arbitrary citation as the whole story.
 */
export function sharedSourcesFor(
  rows: Row[],
  field: string
): { sources: SharedSource[]; rowsWithoutSource: number[] } {
  const byKey = new Map<string, SharedSource>();
  const rowsWithoutSource: number[] = [];
  for (const row of rows) {
    const entries = row.provenance[field]?.sources ?? [];
    if (entries.length === 0) {
      rowsWithoutSource.push(row.row_index);
      continue;
    }
    for (const source of entries) {
      const key = (source as { key?: string }).key ?? `${source.location}::${source.quote}`;
      const existing = byKey.get(key);
      if (existing) existing.rowIndexes.push(row.row_index);
      else
        byKey.set(key, {
          quote: source.quote,
          location: source.location,
          source,
          rowIndexes: [row.row_index],
        });
    }
  }
  return {
    sources: [...byKey.values()].sort(
      (a, b) => b.rowIndexes.length - a.rowIndexes.length
    ),
    rowsWithoutSource,
  };
}

/* ------------------------------------------------------------ study tree */

export type TreeNode = {
  key: string;
  depth: number;
  /** The field whose value names this node; null at the root. */
  field: string | null;
  valueText: string;
  populated: boolean;
  rows: Row[];
  /** The path from the paper to this node. */
  path: { field: string; text: string }[];
  children: TreeNode[];
  /** The findings that stand directly under this node, beside its children. */
  findings: Row[];
};
