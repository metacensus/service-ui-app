// A run's findings read through its own schema: a level per entity, a finding's identity from its entity's key,
// and its fields in the schema's order. The output names no field's role, so nothing here guesses one.

import { runFieldNames, type RunTerms } from "@metacensus/library-ui";
import type { Row, RowLevel } from "@/features/reviewer-workspace/types";
import { allFieldNames, displayText, isPopulated, type TreeNode } from "./groupedFindings";

/** How many of a row's own fields a line shows beside its identity; the rest are in the finding's detail. */
export const LINE_FIELDS = 4;

/** The rows' lineage; a finding without one is a single level of its own fields. */
export const levelsOf = (row: Row): RowLevel[] =>
  row.lineage ?? [{ entity: "", key: String(row.row_index), keyFields: [], fields: allFieldNames([row]) }];

/** A field as a member reads it, in the finding that holds it: the entity of the level that lists it, else the one its qualified name starts with. */
export function fieldNameOf(row: Row, field: string) {
  const level = [...levelsOf(row)].reverse().find((entry) => entry.fields.includes(field));
  return runFieldNames(level?.entity ?? field.slice(0, Math.max(field.lastIndexOf("."), 0)), [field])[0];
}

/** A level's entity as a member reads it. */
export const levelName = (level: RowLevel) => (level.entity ? runFieldNames("", [level.entity])[0] : "Extracted fields");

/** A field a line shows: its name in the summary, as a member reads it under its level, and its value in words. */
export type ShownField = { field: string; name: string; text: string };

const shown = (terms: RunTerms, row: Row, level: RowLevel, field: string): ShownField => ({
  field,
  name: runFieldNames(level.entity, [field])[0],
  text: displayText(terms, row, field),
});

/** What identifies a row within its parent: its entity's key fields that hold a value, else its first field that does. */
export function identityOf(terms: RunTerms, row: Row, level: RowLevel): ShownField[] {
  const named = level.keyFields.filter((field) => isPopulated(row, field));
  const identity = named.length > 0 ? named : level.fields.filter((field) => isPopulated(row, field)).slice(0, 1);
  return identity.map((field) => shown(terms, row, level, field));
}

/** A row's fields besides its identity that hold a value, in the schema's order. */
export function ownFieldsOf(terms: RunTerms, row: Row, level: RowLevel): ShownField[] {
  const identity = new Set(identityOf(terms, row, level).map((entry) => entry.field));
  return level.fields
    .filter((field) => !identity.has(field) && isPopulated(row, field))
    .map((field) => shown(terms, row, level, field));
}

export const leafLevel = (row: Row) => levelsOf(row).at(-1)!;

export const levelOfNode = (node: TreeNode) => node.rows[0] && levelsOf(node.rows[0])[node.depth - 1];

/** A node's place in the tree, from the paper down. */
export const scopeOf = (node: TreeNode) => node.path.map((step) => step.text).join(" › ");

/** The node of `tree` whose key is `key`. */
export function nodeAt(tree: TreeNode, key: string): TreeNode | undefined {
  if (tree.key === key) return tree;
  for (const child of tree.children) {
    const found = nodeAt(child, key);
    if (found) return found;
  }
  return undefined;
}

/**
 * The values a level's findings share: its own row's fields, and the fields of the rows beneath it
 * that hold one value on every finding under it, in the schema's order.
 */
export function sharedFieldsOf(terms: RunTerms, node: TreeNode): ShownField[] {
  const [first] = node.rows;
  if (!first || node.depth === 0) return [];
  return levelsOf(first)
    .slice(node.depth - 1)
    .flatMap((level) => level.fields.map((field) => [level, field] as const))
    .filter(
      ([, field]) =>
        isPopulated(first, field) &&
        node.rows.every((row) => isPopulated(row, field) && displayText(terms, row, field) === displayText(terms, first, field))
    )
    .map(([level, field]) => shown(terms, first, level, field));
}

export function levelLabel(terms: RunTerms, row: Row, level: RowLevel) {
  const text = identityOf(terms, row, level).map((entry) => entry.text).join(" · ");
  return text || runFieldNames("", [level.entity])[0];
}

/** A level per ancestor row, in the result's order, its findings beneath. */
export function buildFindingsTree(terms: RunTerms, rows: Row[]): TreeNode {
  type Draft = { node: TreeNode; children: Map<string, Draft> };
  const draft = (key: string, depth: number, row: Row | null, path: TreeNode["path"]): Draft => {
    const level = row && levelsOf(row)[depth - 1];
    const identity = row && level ? identityOf(terms, row, level) : [];
    const text = row && level ? levelLabel(terms, row, level) : "";
    return {
      children: new Map(),
      node: {
        key,
        depth,
        field: identity[0]?.field ?? null,
        valueText: text,
        populated: identity.length > 0,
        rows: [],
        path: row ? [...path, { field: identity[0]?.field ?? "", text }] : path,
        children: [],
        findings: [],
      },
    };
  };
  const root = draft("tree:schema", 0, null, []);
  for (const row of rows) {
    const levels = levelsOf(row);
    let at = root;
    at.node.rows.push(row);
    levels.slice(0, -1).forEach((level, i) => {
      let next = at.children.get(level.key);
      if (!next) {
        next = draft(`${at.node.key}|${level.key}`, i + 1, row, at.node.path);
        at.children.set(level.key, next);
      }
      next.node.rows.push(row);
      at = next;
    });
    at.node.findings.push(row);
  }
  const seal = ({ node, children }: Draft): TreeNode => ({ ...node, children: [...children.values()].map(seal) });
  return seal(root);
}
