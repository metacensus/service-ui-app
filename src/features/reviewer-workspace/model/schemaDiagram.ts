import type { SchemaGroup, SchemaGroupLabel } from "../types";
import { listLabels } from "./labelList";
import {
  truncateSchemaValue,
  type SchemaExplorerModel,
  type SchemaFieldView,
} from "./schemaView";

/** A label node's key, and the key its reported forms are held under. */
export const labelKey = (vocabulary: string, id: string) => `${vocabulary}:${id}`;

/** The papers whose results hold a label, from its reported forms. */
export const paperCountOf = (forms: { paperIds: string[] }[]) => new Set(forms.flatMap((form) => form.paperIds)).size;

type SchemaDiagramLabelNode = SchemaGroupLabel & {
  kind: "label";
  key: string;
  /** The papers using the label; undefined while a count of none may still grow. */
  papers: number | undefined;
};

type SchemaDiagramFieldNode = {
  kind: "field";
  key: string;
  view: SchemaFieldView;
};

export type SchemaDiagramNode =
  | SchemaDiagramLabelNode
  | SchemaDiagramFieldNode;

/** The nodes of one vocabulary, under its own heading. */
type SchemaDiagramPart = {
  vocabulary: string;
  title: string;
  nodes: SchemaDiagramNode[];
  /** Labels held back behind the part's disclosure; once it is open they are in `nodes`. */
  held: number;
  /** Whether what is held back is not yet counted, and not known to be unused. */
  unsettled: boolean;
  hidden: number;
  long: boolean;
};

type SchemaDiagramSection = {
  title: string;
  /** Every node of the section, across its parts. */
  nodes: SchemaDiagramNode[];
  /** A section's nodes by the vocabulary they belong to; unset for one without. */
  parts?: SchemaDiagramPart[];
  searchable?: boolean;
};

type SectionOptions = {
  vocabulariesFailed?: boolean;
  forms?: Map<string, { paperIds: string[] }[]>;
  counting?: boolean;
  query?: string;
  /** The vocabularies whose unused labels are listed. */
  open?: ReadonlySet<string>;
  /** The selected node, which stays listed. */
  selected?: string | null;
};

const entryCount = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`;

/**
 * A group's sections: Schema fields when it has any, and, when its fields name
 * a vocabulary, Standardized labels with a part for each one, even a part with
 * no entries. A part's heading says how many of its entries papers use, or how
 * many match the query, or that the labels could not be read. A long
 * vocabulary lists its used labels, and its unused ones once opened or
 * searched; a short one lists them all.
 */
export function buildDiagramSections(
  model: SchemaExplorerModel,
  group: SchemaGroup,
  { vocabulariesFailed = false, forms, counting = false, query = "", open = new Set(), selected = null }: SectionOptions = {}
): SchemaDiagramSection[] {
  const present = new Map(model.fields.map((field) => [field.name, field]));
  const papersOf = (key: string) => {
    if (!forms) return undefined;
    const papers = paperCountOf(forms.get(key) ?? []);
    return papers === 0 && counting ? undefined : papers;
  };
  const labelNodes = group.labels.map((label) => {
    const key = labelKey(label.vocabulary, label.id);
    return { ...label, kind: "label" as const, key, papers: papersOf(key) };
  });
  const parts = group.vocabularies.map((name): SchemaDiagramPart => {
    const all = labelNodes.filter((node) => node.vocabulary === name);
    const list = listLabels(all, (node) => node.papers, { query, pinned: selected ? [selected] : [] });
    const used = all.filter((node) => node.papers).length;
    const detail = vocabulariesFailed
      ? "labels could not be read"
      : all.length === 0
        ? "no entries"
        : list.searching
          ? `${list.matched} ${list.matched === 1 ? "match" : "matches"}`
          : forms
            ? `${used} of ${all.length} in use${counting ? " so far" : ""}`
            : entryCount(all.length);
    return {
      vocabulary: name,
      title: `${name} · ${detail}`,
      nodes: open.has(name) ? [...list.lead, ...list.rest] : list.lead,
      held: list.rest.length,
      unsettled: list.rest.some((node) => node.papers === undefined),
      hidden: list.hidden,
      long: list.long,
    };
  });
  const sections: SchemaDiagramSection[] = [
    {
      title: "Standardized labels",
      nodes: parts.flatMap((part) => part.nodes),
      parts,
      searchable: !vocabulariesFailed && parts.some((part) => part.long),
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
