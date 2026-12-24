// What the drill-down reads from a row: its values as text, its fields, search over both, and the sources behind a shared value.
// Nothing here names a field: every rule reads the row's own fields.

import {
  dataWorkspaceFieldStatusTargets,
  dataWorkspaceFieldValue,
  dataWorkspaceHasPopulatedValue,
  dataWorkspaceRowMatchesField,
  dataWorkspaceValueText,
  humanizeDataWorkspaceField,
  type DataWorkspaceStatusFilter,
} from "@/features/reviewer-workspace/model/dataWorkspace";
import type { RowReviewState } from "@/features/reviewer-workspace/model/rowStatus";
import type { Row, RunLabels } from "@/features/reviewer-workspace/types";

/** Display label for a field; the field name itself stays visible in detail. */
export function fieldLabel(labels: RunLabels, field: string): string {
  const override = labels.field_labels[field];
  if (override) return override;
  // Raw-only fields drop the "Raw" suffix; the field name stays in tooltips.
  return humanizeDataWorkspaceField(field).replace(/ Raw$/, "");
}

/* ------------------------------------------------------------------ values */

function readableToken(text: string): string {
  return /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(text) ? text.replace(/_/g, " ") : text;
}

/** Product's own value text, plus comma-joined arrays and readable tokens. */
export function displayText(row: Row, field: string): string {
  const value = dataWorkspaceFieldValue(row, field);
  const provenance = row.provenance[field];
  if (Array.isArray(value) && value.length > 0) {
    return value.map((entry) => readableToken(dataWorkspaceValueText(entry))).join(", ");
  }
  return readableToken(dataWorkspaceValueText(value, provenance));
}

/** Table text: missing values say so in the table's own voice. */
export function cellText(row: Row, field: string): string {
  const value = dataWorkspaceFieldValue(row, field);
  if (dataWorkspaceHasPopulatedValue(value)) return displayText(row, field);
  return row.provenance[field]?.extraction_certainty === "abstained"
    ? "abstained — not recoverable from source"
    : "not recorded";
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

/**
 * Literal matching over the stored value and the displayed label of a
 * normalized value: the case-insensitive query must be a literal substring of
 * one of those two. Field names are never searched. There is no synonym
 * expansion beyond the displayed labels.
 */
export function rowMatchesQuery(labels: RunLabels, row: Row, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  for (const value of Object.values(row.identity)) {
    const text = dataWorkspaceValueText(value);
    if (text && text.toLowerCase().includes(needle)) return true;
  }
  for (const [field, value] of Object.entries(row.fields)) {
    if (!isPopulated(row, field)) continue;
    const text = dataWorkspaceValueText(value, row.provenance[field]);
    if (text && text.toLowerCase().includes(needle)) return true;
  }
  // A stored ID also matches by the label the run's vocabulary gives it, as the tree shows it.
  for (const [field, names] of Object.entries(labels.id_labels)) {
    if (!isPopulated(row, field)) continue;
    const shown = [row.fields[field]].flat().map((id) => names[String(id)] ?? "");
    if (shown.some((label) => label.toLowerCase().includes(needle))) return true;
  }
  return false;
}

/**
 * Row indexes passing search plus the Field and Review-status filters,
 * composed exactly as the mock-up workspace drives them. The tree is always
 * built from the complete row set — this only narrows what is displayed.
 */
export function matchedRowIndexes(
  labels: RunLabels,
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
    if (!rowMatchesQuery(labels, row, filters.query)) continue;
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

export { humanizeDataWorkspaceField, dataWorkspaceValueText };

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
