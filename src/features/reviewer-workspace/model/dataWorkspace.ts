import { displayValue } from "./display";
import type {
  ProvenanceEntry,
  Row,
  SchemaField,
} from "../types";

export type DataWorkspaceStatusFilter =
  | "all"
  | "open"
  | "approved"
  | "corrected"
  | "flagged";

export const DATA_WORKSPACE_STATUS_FILTERS: readonly DataWorkspaceStatusFilter[] = [
  "all",
  "open",
  "approved",
  "corrected",
  "flagged",
];

export function isDataWorkspaceStatusFilter(
  value: unknown
): value is DataWorkspaceStatusFilter {
  return (DATA_WORKSPACE_STATUS_FILTERS as readonly unknown[]).includes(value);
}

export type DataWorkspaceSelectedValue = {
  paperId: string;
  rowIndex: number;
  field: string;
};

type DataWorkspaceFieldOptionGroupId =
  | "key"
  | "other";

export type DataWorkspaceFieldOption = {
  value: string;
  label: string;
  field: SchemaField;
};

export type DataWorkspaceFieldOptionGroup = {
  id: DataWorkspaceFieldOptionGroupId;
  label: string;
  options: DataWorkspaceFieldOption[];
};

const DATA_WORKSPACE_FIELD_OPTION_GROUPS: Array<{
  id: DataWorkspaceFieldOptionGroupId;
  label: string;
}> = [
  { id: "key", label: "Finding key" },
  { id: "other", label: "Other fields" },
];

const DATA_WORKSPACE_RESEARCH_ACRONYMS = new Set([
  "id",
  "pmid",
  "doi",
  "ci",
  "n",
  "sd",
  "ppv",
  "npv",
  "hwe",
]);

export function dataWorkspaceHasPopulatedValue(value: unknown): boolean {
  return !(
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0)
  );
}

export function dataWorkspaceValueText(
  value: unknown,
  provenance?: ProvenanceEntry | null
): string {
  return displayValue(value, provenance);
}

export function dataWorkspaceFieldValue(row: Row, field: string): unknown {
  if (Object.prototype.hasOwnProperty.call(row.fields, field)) {
    return row.fields[field];
  }
  return row.identity[field];
}

export function dataWorkspaceFieldIsVisible(row: Row, field: string): boolean {
  return (
    dataWorkspaceHasPopulatedValue(dataWorkspaceFieldValue(row, field)) ||
    row.provenance[field]?.extraction_certainty === "abstained"
  );
}

export function buildDataWorkspaceFieldOptionGroups(
  fields: SchemaField[]
): DataWorkspaceFieldOptionGroup[] {
  const optionsByGroup = new Map<
    DataWorkspaceFieldOptionGroupId,
    DataWorkspaceFieldOption[]
  >(
    DATA_WORKSPACE_FIELD_OPTION_GROUPS.map((group) => [
      group.id,
      [] as DataWorkspaceFieldOption[],
    ])
  );
  const seenFields = new Set<string>();

  for (const field of fields) {
    if (seenFields.has(field.name)) continue;
    seenFields.add(field.name);

    const option = {
      value: field.name,
      label: humanizeDataWorkspaceField(field.name),
      field,
    };
    optionsByGroup
      .get(field.identity_dimension ? "key" : "other")
      ?.push(option);
  }

  return DATA_WORKSPACE_FIELD_OPTION_GROUPS.flatMap((group) => {
    const options = optionsByGroup.get(group.id) ?? [];
    if (options.length === 0) return [];
    return [
      {
        ...group,
        options: options.sort((a, b) => a.label.localeCompare(b.label)),
      },
    ];
  });
}

export function dataWorkspaceRowMatchesField(row: Row, fieldFilter: string): boolean {
  if (fieldFilter === "all") return true;
  return dataWorkspaceFieldIsVisible(row, fieldFilter);
}

export function dataWorkspaceFieldStatusTargets(
  row: Row,
  fieldFilter: string
): string[] {
  if (fieldFilter !== "all") return [fieldFilter];
  return Object.keys(row.fields).filter((field) =>
    dataWorkspaceFieldIsVisible(row, field)
  );
}

export function humanizeDataWorkspaceField(field: string): string {
  return field
    .split("_")
    .filter(Boolean)
    .map((word) => {
      const normalized = word.toLowerCase();
      if (DATA_WORKSPACE_RESEARCH_ACRONYMS.has(normalized)) {
        return normalized.toUpperCase();
      }
      return normalized.charAt(0).toUpperCase() + normalized.slice(1);
    })
    .join(" ");
}
