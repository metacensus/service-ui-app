import { useMemo, useState } from "react";
import { Button, Choice as ChoiceList, SearchInput } from "@metacensus/library-ui";

import { choicesOf, nameOf, type Choice, type Direction, type Filter, type ReadTable, type Tools } from "../../model/schemaTable";
import { KINDS } from "./kinds";

/** The most values a panel draws before "Show all". */
const SHOWN = 50;

/** A mark as a panel and a token name it: its words, or "Empty" for a cell with none. */
export const choiceLabel = (choice: Choice) => (choice === "empty" ? "Empty" : KINDS[choice].label);

const SORTS = [
  { value: "none", label: "None" },
  { value: "ascending", label: "Ascending" },
  { value: "descending", label: "Descending" },
] as const;

/** A count as a choice describes it, muted where the other filters leave none. */
const counted = (count: number) => <span className={count === 0 ? "text-muted-foreground" : undefined}>{count}</span>;

/**
 * A column's panel, as library-ui `DataTable`'s header panel: its sort, its
 * marks and its values, each counted over the rows every other filter leaves,
 * and what clears its filter. It is drawn only while open, so its choices are
 * counted only then.
 */
export function ColumnPanel({
  table,
  column,
  filters,
  sort,
  onSort,
  onFilter,
}: {
  table: ReadTable;
  column: string;
  filters: Tools["filters"];
  sort: Direction | undefined;
  onSort: (direction: Direction | undefined) => void;
  onFilter: (filter: Filter | undefined) => void;
}) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const { marks, values } = useMemo(() => choicesOf(table, column, filters), [table, column, filters]);
  const filter = filters.get(column) ?? { marks: [], values: [] };
  const set = (next: Filter) => onFilter(next.marks.length === 0 && next.values.length === 0 ? undefined : next);
  // Chosen values come first and always show, so each can be unchecked; the rest are those the search finds.
  const chosen = values.filter(({ value }) => filter.values.includes(value));
  const found = values.filter(({ value }) => !filter.values.includes(value) && nameOf(table, column, value).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const drawn = [...chosen, ...(all ? found : found.slice(0, SHOWN))];

  return (
    <div className="flex flex-col gap-3 text-sm">
      <ChoiceList label="Sort" options={SORTS} value={sort ?? "none"} onChange={(value) => onSort(value === "none" ? undefined : value)} />
      {marks.length > 0 && (
        <ChoiceList
          multiple
          label="Marks"
          visible={marks.length}
          options={marks.map(({ choice, count }) => ({ value: choice, label: choiceLabel(choice), description: counted(count) }))}
          value={filter.marks}
          onChange={(chosen) => set({ ...filter, marks: chosen })}
        />
      )}
      <div className="flex flex-col gap-2">
        <SearchInput aria-label="Find a value" placeholder="Find a value" value={query} onChange={setQuery} />
        {drawn.length > 0 ? (
          <ChoiceList
            multiple
            className="max-h-64 overflow-auto"
            label="Values"
            visible={drawn.length}
            options={drawn.map(({ value, count }) => ({ value, label: nameOf(table, column, value), description: counted(count) }))}
            value={filter.values}
            onChange={(next) => set({ ...filter, values: next })}
          />
        ) : (
          <p className="text-xs text-muted-foreground">{values.length === 0 ? "No values to filter by." : "No value matches."}</p>
        )}
        {drawn.length < chosen.length + found.length && (
          <Button size="compact" variant="text" onClick={() => setAll(true)}>
            Show all {chosen.length + found.length} values
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Counts are rows the other filters leave.</p>
      <Button disabled={!filters.has(column)} size="compact" variant="secondary" onClick={() => onFilter(undefined)}>
        Clear filter
      </Button>
    </div>
  );
}
