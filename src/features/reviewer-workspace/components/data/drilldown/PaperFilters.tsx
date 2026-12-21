import { Chip, Combobox, Field, Label, Popover, Select } from "@metacensus/library-ui";
import {
  DATA_WORKSPACE_STATUS_FILTERS,
  type DataWorkspaceFieldOption,
  type DataWorkspaceFieldOptionGroup,
  type DataWorkspaceStatusFilter,
} from "@/features/reviewer-workspace/model/dataWorkspace";

type FilterChip = { key: "field" | "status"; text: string };

const statusLabel = (status: DataWorkspaceStatusFilter) => `${status.charAt(0).toUpperCase()}${status.slice(1)}`;

export function activeFilters(
  fieldGroups: DataWorkspaceFieldOptionGroup[],
  fieldFilter: string,
  statusFilter: DataWorkspaceStatusFilter
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (fieldFilter !== "all") {
    const option = fieldGroups.flatMap((group) => group.options).find((candidate) => candidate.value === fieldFilter);
    chips.push({ key: "field", text: `Field: ${option?.label ?? fieldFilter}` });
  }
  if (statusFilter !== "all") chips.push({ key: "status", text: `Status: ${statusLabel(statusFilter)}` });
  return chips;
}

export function PaperFilters({
  fieldGroups,
  fieldFilter,
  statusFilter,
  onFieldFilterChange,
  onStatusFilterChange,
}: {
  fieldGroups: DataWorkspaceFieldOptionGroup[];
  fieldFilter: string;
  statusFilter: DataWorkspaceStatusFilter;
  onFieldFilterChange: (field: string) => void;
  onStatusFilterChange: (status: DataWorkspaceStatusFilter) => void;
}) {
  const chips = activeFilters(fieldGroups, fieldFilter, statusFilter);
  const clear = { field: () => onFieldFilterChange("all"), status: () => onStatusFilterChange("all") };
  return (
    <>
      <Popover
        trigger={
          <>
            Filters
            {chips.length > 0 && (
              <>
                <span aria-hidden="true" className="ml-1.5 tabular-nums">
                  {chips.length}
                </span>
                <span className="sr-only">{chips.length} on</span>
              </>
            )}
          </>
        }
        align="start"
        className="w-80"
      >
        <div className="flex flex-col gap-3">
          <Field>
            <Label>Field</Label>
            <Combobox<DataWorkspaceFieldOption>
              sections={fieldGroups.map((group) => ({ title: group.label, items: group.options }))}
              itemKey={(option) => option.value}
              itemLabel={(option) => option.label}
              value={fieldFilter === "all" ? null : fieldFilter}
              onChange={(value) => onFieldFilterChange(value ?? "all")}
              placeholder="All populated fields"
              openOn="focus"
            />
          </Field>
          <Field>
            <Label>Review status</Label>
            <Select value={statusFilter} onChange={(event) => onStatusFilterChange(event.target.value as DataWorkspaceStatusFilter)}>
              {DATA_WORKSPACE_STATUS_FILTERS.map((status) => (
                <option key={status} value={status}>
                  {status === "all" ? "All statuses" : statusLabel(status)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Popover>
      {chips.map((chip) => (
        <Chip key={chip.key} family="purple" onRemove={clear[chip.key]} removeLabel="Remove">
          {chip.text}
        </Chip>
      ))}
    </>
  );
}
