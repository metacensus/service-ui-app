// A run's findings read through its own schema: a level per entity, a finding's identity from its entity's key,
// and its fields in the schema's order. The output names no field's role, so nothing here guesses one;
// `fieldMap.ts` holds the names of one topic's schema, which a run that holds them reads through instead.

import type { Row, RowLevel, RunLabels } from "@/features/reviewer-workspace/types";
import { fieldMapApplies, type TreeOrder } from "./fieldMap";
import {
  allFieldNames,
  buildPaperTree,
  displayText,
  fieldLabel,
  humanizeDataWorkspaceField,
  isPopulated,
  type TreeNode,
} from "./groupedFindings";

/** How many of a row's own fields a line shows beside its identity; the rest are in the finding's detail. */
export const LINE_FIELDS = 4;

/** Whether the rows are read through the field map of one topic's schema. */
export const usesFieldMap = (rows: Row[]) =>
  fieldMapApplies([...rows.flatMap((row) => row.lineage?.flatMap((level) => level.fields) ?? []), ...allFieldNames(rows)]);

/** The rows' lineage; a finding without one is a single level of its own fields. */
export const levelsOf = (row: Row): RowLevel[] =>
  row.lineage ?? [{ entity: "", key: String(row.row_index), keyFields: [], fields: allFieldNames([row]) }];

/** A field's label, by its name in the schema summary: an entity-qualified name drops the entity, which the level says. */
export function levelFieldLabel(labels: RunLabels, name: string) {
  return labels.field_labels[name] ? fieldLabel(labels, name) : fieldLabel(labels, name.slice(name.lastIndexOf(".") + 1));
}

/** A value as the run's vocabulary labels it, else as printed. */
export function valueText(labels: RunLabels, row: Row, field: string) {
  const names = labels.id_labels[field];
  if (names) {
    const shown = [row.fields[field]].flat().map((id) => names[String(id)]);
    if (shown.every(Boolean)) return shown.join(", ");
  }
  return displayText(row, field);
}

export type ShownField = { field: string; text: string };

/** What identifies a row within its parent: its entity's key fields that hold a value, else its first field that does. */
export function identityOf(labels: RunLabels, row: Row, level: RowLevel): ShownField[] {
  const named = level.keyFields.filter((field) => isPopulated(row, field));
  const identity = named.length > 0 ? named : level.fields.filter((field) => isPopulated(row, field)).slice(0, 1);
  return identity.map((field) => ({ field, text: valueText(labels, row, field) }));
}

/** A row's fields besides its identity that hold a value, in the schema's order. */
export function ownFieldsOf(labels: RunLabels, row: Row, level: RowLevel): ShownField[] {
  const identity = new Set(identityOf(labels, row, level).map((entry) => entry.field));
  return level.fields
    .filter((field) => !identity.has(field) && isPopulated(row, field))
    .map((field) => ({ field, text: valueText(labels, row, field) }));
}

/** The finding's own level, the last of its lineage. */
export const leafLevel = (row: Row) => levelsOf(row).at(-1)!;

/** The level a node of the schema-derived tree stands for. */
export const levelOfNode = (node: TreeNode) => node.rows[0] && levelsOf(node.rows[0])[node.depth - 1];

/** The label of a level of the tree. */
export function levelLabel(labels: RunLabels, row: Row, level: RowLevel) {
  const text = identityOf(labels, row, level).map((entry) => entry.text).join(" · ");
  return text || humanizeDataWorkspaceField(level.entity);
}

/** A level per ancestor row, in the result's order, its findings beneath. */
export function buildEntityTree(labels: RunLabels, rows: Row[]): TreeNode {
  type Draft = { node: TreeNode; children: Map<string, Draft> };
  const draft = (key: string, depth: number, row: Row | null, path: TreeNode["path"]): Draft => {
    const level = row && levelsOf(row)[depth - 1];
    const identity = row && level ? identityOf(labels, row, level) : [];
    const text = row && level ? levelLabel(labels, row, level) : "";
    return {
      children: new Map(),
      node: {
        key,
        depth,
        field: identity[0]?.field ?? null,
        tier: null,
        valueText: text,
        populated: identity.length > 0,
        rows: [],
        path: row ? [...path, { field: identity[0]?.field ?? "", text }] : path,
        lifted: [],
        liftedOverflow: [],
        split: null,
        children: [],
        projection: null,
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
    at.node.findings!.push(row);
  }
  const seal = ({ node, children }: Draft): TreeNode => ({ ...node, children: [...children.values()].map(seal) });
  return seal(root);
}

/** The findings of a paper as a tree: the topic's own where its field map applies, else the run's schema's. */
export const buildFindingsTree = (labels: RunLabels, rows: Row[], order: TreeOrder): TreeNode =>
  usesFieldMap(rows) ? buildPaperTree(labels, rows, order) : buildEntityTree(labels, rows);
