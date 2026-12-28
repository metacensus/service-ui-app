// Schema-first selection over the run's entity groups and the per-paper counts read from each result: group → category.

import type { Row, SchemaGroup } from "@/features/reviewer-workspace/types";

/** The group of papers, beside the run's entity groups. */
export const PAPER = "Paper";

export type PaperIndex = {
  paper_id: string;
  row_count: number;
  author?: string;
  year?: number;
  journal?: string;
  /** group → category key → findings; absent until the paper's result is counted. */
  categories?: Record<string, Record<string, number>>;
};

export type SchemaIndex = {
  run_id: string;
  papers: PaperIndex[];
};

/** A category chip: one entry of a vocabulary. A row falls in it when any of `fields` holds `id`. */
export type CategoryDef = { key: string; label: string; aliases: string[]; fields: string[]; id: string };

/** One list of a table: the entries of one vocabulary and the fields that hold it. */
export type CategoryList = { vocabulary: string; fields: string[]; categories: CategoryDef[] };

/**
 * The run's groups as the Data table offers them: `lists` keeps each vocabulary of a table apart,
 * and `categories` is their entries in one run.
 */
export type Catalog = { name: string; title: string; lists: CategoryList[]; categories: CategoryDef[] }[];

export const catalogOf = (groups: SchemaGroup[]): Catalog =>
  groups.map(({ name, title, labels }) => {
    const byVocabulary = new Map<string, CategoryList>();
    for (const { vocabulary, id, label, aliases, fields } of labels) {
      const list = byVocabulary.get(vocabulary) ?? { vocabulary, fields: [], categories: [] };
      byVocabulary.set(vocabulary, list);
      for (const field of fields) if (!list.fields.includes(field)) list.fields.push(field);
      list.categories.push({ key: encodeURIComponent(`${vocabulary}/${id}`), label, aliases, fields, id });
    }
    const lists = [...byVocabulary.values()];
    return { name, title, lists, categories: lists.flatMap((list) => list.categories) };
  });

export const listsFor = (catalog: Catalog, group: string): CategoryList[] =>
  catalog.find((entry) => entry.name === group)?.lists ?? [];

export const categoriesFor = (catalog: Catalog, group: string): CategoryDef[] =>
  catalog.find((entry) => entry.name === group)?.categories ?? [];

/**
 * A category over the papers in scope. `papers` holds it, and is undefined while none
 * counted holds it and one in scope is not counted; `elsewhere` holds it outside scope.
 */
export type CategoryCount = { papers: number | undefined; elsewhere: number };

export function categoryCountOf(all: PaperIndex[], scoped: PaperIndex[], group: string, key: string): CategoryCount {
  const holds = (paper: PaperIndex) => (paper.categories?.[group]?.[key] ?? 0) > 0;
  const inScope = new Set(scoped);
  const papers = scoped.filter(holds).length;
  return {
    papers: papers === 0 && scoped.some((paper) => !paper.categories) ? undefined : papers,
    elsewhere: all.filter((paper) => !inScope.has(paper) && holds(paper)).length,
  };
}

/* ------------------------------------------------------------- selection */

/** group → chosen category keys. Paper: the chosen paper ids. */
export type SelectionState = Record<string, string[]>;

export function selectionOfTermKeys(keys: string[], catalog: Catalog, paperIds: string[]): SelectionState {
  const papers = new Set(paperIds);
  const selection: SelectionState = {};
  for (const key of keys) {
    const [group, id, extra] = key.split("|");
    if (extra !== undefined || id === undefined) continue;
    const known = group === PAPER ? papers.has(id) : categoriesFor(catalog, group).some((category) => category.key === id);
    if (!known) continue;
    const chosen = (selection[group] ??= []);
    if (!chosen.includes(id)) chosen.push(id);
  }
  return selection;
}

/** One colored bubble: a chosen category or a chosen paper. */
export type Term = {
  key: string;
  group: string;
  category: CategoryDef;
  label: string;
};

export const termOf = (group: string, category: CategoryDef): Term => ({
  key: `${group}|${category.key}`,
  group,
  category,
  label: category.label,
});

export function selectedTerms(
  selection: SelectionState,
  catalog: Catalog,
  paperName: (paperId: string) => string = (id) => id
): Term[] {
  return [
    ...catalog.flatMap(({ name, categories }) =>
      categories
        .filter((category) => selection[name]?.includes(category.key))
        .map((category) => termOf(name, category))
    ),
    ...(selection[PAPER] ?? []).map((id) => ({
      key: `${PAPER}|${id}`,
      group: PAPER,
      category: { key: id, label: paperName(id), aliases: [], fields: [], id },
      label: paperName(id),
    })),
  ];
}

export function termCount(paper: PaperIndex, term: Term): number {
  if (term.group === PAPER) return paper.paper_id === term.category.id ? paper.row_count : 0;
  return paper.categories?.[term.group]?.[term.category.key] ?? 0;
}

export type Combine = "any" | "all";
export type SortMode = "matches" | "findings" | "az";

export function rowMatcher(terms: Term[], combine: Combine, paperId: string) {
  const byGroup = new Map<string, Term[]>();
  for (const term of terms) byGroup.set(term.group, [...(byGroup.get(term.group) ?? []), term]);
  const hit = (row: Row, term: Term) =>
    term.group === PAPER
      ? term.category.id === paperId
      : term.category.fields.some((field) => [row.fields[field]].flat().includes(term.category.id));
  return (row: Row) => {
    const groups = [...byGroup.values()].map((list) => list.some((term) => hit(row, term)));
    return combine === "all" ? groups.every(Boolean) : groups.some(Boolean);
  };
}

/* ---------------------------------------------------------------- colors */

export const TERM_COLORS = [
  { dot: "#4f46e5", soft: "#eef2ff", ring: "#c7d2fe", text: "#3730a3" }, // indigo
  { dot: "#059669", soft: "#ecfdf5", ring: "#a7f3d0", text: "#065f46" }, // emerald
  { dot: "#d97706", soft: "#fffbeb", ring: "#fde68a", text: "#92400e" }, // amber
  { dot: "#e11d48", soft: "#fff1f2", ring: "#fecdd3", text: "#9f1239" }, // rose
  { dot: "#0284c7", soft: "#f0f9ff", ring: "#bae6fd", text: "#075985" }, // sky
  { dot: "#7c3aed", soft: "#f5f3ff", ring: "#ddd6fe", text: "#5b21b6" }, // violet
  { dot: "#0d9488", soft: "#f0fdfa", ring: "#99f6e4", text: "#115e59" }, // teal
  { dot: "#ea580c", soft: "#fff7ed", ring: "#fed7aa", text: "#9a3412" }, // orange
  { dot: "#db2777", soft: "#fdf2f8", ring: "#fbcfe8", text: "#9d174d" }, // pink
  { dot: "#65a30d", soft: "#f7fee7", ring: "#d9f99d", text: "#3f6212" }, // lime
];
export type TermColor = (typeof TERM_COLORS)[number];
