import { useId, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { AnalysisFilter_Operator, type AnalysisCounts, type AnalysisFilter } from "@metacensus/library-api";
import { Button, Checkbox, Dialog, Meter, SearchInput, counted } from "@metacensus/library-ui";
import {
  computedChange,
  computedReason,
  filledText,
  groupsOf,
  isSparse,
  keeps,
  keepsText,
  leftOutByCounts,
  statsOf,
  toggled,
  unlistedText,
  type Field,
  type Reading,
  type RunData,
} from "./model";

type PickerProps = {
  data: RunData;
  /** The clauses and filters the selection already holds; a field sits in at most one. */
  filters: AnalysisFilter[];
  /** The other of the exposure and the comparator, when the pick is one of them under counts: the contract lets them share a field, with no value in both. */
  pairedWith?: AnalysisFilter;
  /** The values the pair keeps of a field, left out of its list. */
  heldIn?: (field: string) => string[];
  includeDerived: boolean;
  /** The selection's counts, whose computed fields leave rows out while it keeps reported values only. */
  counts?: AnalysisCounts;
  /** Under `counts`, the arms a row keeps one of; among `filters`. */
  arms?: AnalysisFilter[];
  /** The confirming button's name. */
  submit: string;
  onAdd: (filter: AnalysisFilter) => void;
  onCancel: () => void;
};

/** The picker's content: a search, the schema's fields in groups, the picked
 *  field's values, and the counts the filter would keep. */
export const FilterPicker = ({ data, filters, pairedWith, heldIn, includeDerived, counts: selected, arms = [], submit, onAdd, onCancel }: PickerProps) => {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Field | undefined>();
  const [ticked, setTicked] = useState<string[]>([]);
  const taken = useMemo(
    () => new Set(filters.filter((filter) => filter !== pairedWith).map((filter) => filter.field)),
    [filters, pairedWith],
  );
  const needle = query.trim().toLowerCase();
  const groups = groupsOf(data.fields, taken)
    .map((group) => ({
      ...group,
      fields: group.fields.filter(
        (field) => !needle || `${field.name} ${field.description}`.toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.fields.length > 0);
  const stats = picked && statsOf(data, picked, includeDerived);
  const held = picked && heldIn ? heldIn(picked.name) : [];
  const values = stats?.values.filter((value) => !held.includes(value.id));
  const candidate: AnalysisFilter | undefined =
    picked && ticked.length > 0
      ? { field: picked.name, operator: AnalysisFilter_Operator.In, values: ticked, acts: [] }
      : undefined;
  // Under counts a row is a candidate when either arm keeps it, so the pair's arm is not counted with this one.
  const alone = filters.filter((filter) => filter !== pairedWith && !arms.includes(filter));
  const reading: Reading = pairedWith ? { filters: alone, arms: candidate ? [candidate] : [] } : { filters: candidate ? [...alone, candidate] : alone, arms };
  const counts = keeps(data, reading, includeDerived, selected);
  const computed = leftOutByCounts(data, reading, includeDerived, selected);
  const heading = useId();

  return (
    <div className="flex h-[560px] flex-col gap-3">
      <SearchInput aria-label="Search fields" value={query} onChange={setQuery} />
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto" role="group" aria-label="Fields">
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{group.title}</h3>
              <ul className="flex flex-col gap-1">
                {group.fields.map((field) => {
                  const { fill, values } = statsOf(data, field, includeDerived);
                  const sparse = isSparse(fill);
                  return (
                    <li key={field.name}>
                      <button
                        type="button"
                        aria-pressed={picked?.name === field.name}
                        data-sparse={sparse ? "" : undefined}
                        className={`flex w-full flex-col gap-1 rounded border border-(--mc-hairline) p-2 text-left ${
                          picked?.name === field.name ? "bg-(--wb-code)" : ""
                        } ${sparse ? "border-dashed bg-(--mc-grey-tint)" : ""}`}
                        onClick={() => {
                          setPicked(field);
                          setTicked([]);
                        }}
                      >
                        <span className="text-sm font-medium">{field.name}</span>
                        {field.description && <span className="text-xs">{field.description}</span>}
                        <span className="text-xs">
                          {counted(values.length, "value", "values")}{field.derived ? " · derived" : ""}
                        </span>
                        {fill !== undefined && (
                          <Meter aria-label={`${field.name} fill`} value={fill} valueText={filledText(fill)} />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {groups.length === 0 && <p className="text-sm">No field matches.</p>}
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {picked && stats ? (
            <>
              <h3 id={heading} className="text-sm font-semibold">
                {picked.name} values
              </h3>
              <ul aria-labelledby={heading} className="flex flex-col gap-1">
                {values?.map((value) => (
                  <li key={value.id}>
                    <Checkbox
                      label={`${value.label} · ${counted(value.rows, "row", "rows")} · ${counted(value.studies, "study", "studies")}`}
                      checked={ticked.includes(value.id)}
                      onChange={() => setTicked(toggled(ticked, value.id))}
                    />
                  </li>
                ))}
              </ul>
              {stats.unlisted.rows > 0 && <p className="text-sm">{unlistedText(stats.unlisted)}</p>}
            </>
          ) : (
            <p className="text-sm">Pick a field to see its values.</p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 border-t border-(--mc-hairline) pt-3">
        <p role="status" className="text-sm">
          {keepsText(counts)}
          {computed.length > 0 && ` · Left out: ${computedReason(computed)} ${computedChange}`}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={!candidate} onClick={() => candidate && onAdd(candidate)}>
            {submit}
          </Button>
        </div>
      </div>
    </div>
  );
};

type DialogProps = Omit<PickerProps, "onCancel"> & { title: string; open: boolean; onClose: () => void };

/** The picker in focus mode. */
export const FilterDialog = ({ title, open, onClose, onAdd, ...picker }: DialogProps) => (
  <Dialog open={open} onClose={onClose} title={title} className="w-240">
    {open && (
      <FilterPicker
        {...picker}
        onAdd={(filter) => {
          onAdd(filter);
          onClose();
        }}
        onCancel={onClose}
      />
    )}
  </Dialog>
);

type AddFilterProps = Omit<DialogProps, "title" | "open" | "onClose" | "submit">;

/** **+ Add filter**, which opens the picker. */
const AddFilter = (props: AddFilterProps) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4" /> Add filter
      </Button>
      <FilterDialog {...props} title="Add filter" submit="Add filter" open={open} onClose={() => setOpen(false)} />
    </>
  );
};

export default AddFilter;
