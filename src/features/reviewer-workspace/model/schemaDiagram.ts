import type { SchemaGroup, SchemaGroupLabel } from "../types";
import {
  truncateSchemaValue,
  type SchemaExplorerModel,
  type SchemaFieldView,
} from "./schemaView";

/** A label node's key, and the key its reported forms are held under. */
export const labelKey = (vocabulary: string, id: string) => `${vocabulary}:${id}`;

type SchemaDiagramLabelNode = SchemaGroupLabel & { kind: "label"; key: string };

type SchemaDiagramFieldNode = {
  kind: "field";
  key: string;
  view: SchemaFieldView;
};

export type SchemaDiagramNode =
  | SchemaDiagramLabelNode
  | SchemaDiagramFieldNode;

/** The nodes of one vocabulary, under its own heading. */
type SchemaDiagramPart = { title: string; nodes: SchemaDiagramNode[] };

type SchemaDiagramSection = {
  title: string;
  /** Every node of the section, across its parts. */
  nodes: SchemaDiagramNode[];
  /** A section's nodes by the vocabulary they belong to; unset for one without. */
  parts?: SchemaDiagramPart[];
};

const entryCount = (count: number) =>
  count === 0 ? "no entries" : `${count} ${count === 1 ? "entry" : "entries"}`;

/**
 * A group's sections: Schema fields when it has any, and, when its fields name
 * a vocabulary, Standardized labels with a part for each one, even a part with
 * no entries; when the vocabularies could not be read, each part says so in
 * place of its entry count.
 */
export function buildDiagramSections(
  model: SchemaExplorerModel,
  group: SchemaGroup,
  vocabulariesFailed = false
): SchemaDiagramSection[] {
  const present = new Map(model.fields.map((field) => [field.name, field]));
  const labelNodes = group.labels.map((label) => ({
    ...label,
    kind: "label" as const,
    key: labelKey(label.vocabulary, label.id),
  }));
  const sections: SchemaDiagramSection[] = [
    {
      title: "Standardized labels",
      nodes: labelNodes,
      parts: group.vocabularies.map((name) => {
        const nodes = labelNodes.filter((node) => node.vocabulary === name);
        const detail = vocabulariesFailed ? "labels could not be read" : entryCount(nodes.length);
        return { title: `${name} · ${detail}`, nodes };
      }),
    },
    {
      title: "Schema fields",
      nodes: group.fields.map((name) => ({
        kind: "field" as const,
        key: `field:${name}`,
        view: present.get(name)!,
      })),
    },
  ];
  return sections.filter((section) => section.nodes.length > 0 || section.parts?.length);
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatFillRate(fillRate: number): string {
  if (fillRate >= 1) return "100%";
  const pct = Math.round(fillRate * 100);
  if (pct <= 0) return fillRate > 0 ? "<1%" : "0%";
  return `${pct}%`;
}

type SchemaFieldStatsView = {
  type: string;
  fillRate: string;
  papersPopulating: string;
  distinctValues: string;
  topValues: { value: string; formattedCount: string }[];
};

export function buildFieldStatsView(
  field: SchemaFieldView,
  totalPapers: number
): SchemaFieldStatsView {
  return {
    type: field.field.type ?? "unspecified",
    fillRate: formatFillRate(field.fillRate),
    papersPopulating: `${field.field.papers_populating} of ${totalPapers}`,
    distinctValues: formatCount(field.field.distinct_values),
    topValues: (field.field.top_values ?? []).slice(0, 5).map((value) => ({
      value: truncateSchemaValue(value.value),
      formattedCount: formatCount(value.count),
    })),
  };
}
