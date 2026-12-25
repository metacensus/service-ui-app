import { useMemo, useState } from "react";
import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { Button, Chip, SearchInput } from "@metacensus/library-ui";
import { KindIcon } from "../../reviewer-workspace";
import {
  derivedChange,
  derivedReason,
  fieldMatches,
  fieldOf,
  filledText,
  groupsOf,
  isSparse,
  keepsText,
  labelOf,
  panelSelection,
  fieldName,
  readableBy,
  refusedOf,
  refusedText,
  selectionKeeps,
  selectionLeftOut,
  statsOf,
  takenBy,
  tallyWords,
  topText,
  topValues,
  unlistedText,
  unreadText,
  keepersFirst,
  usedBy,
  valueKeeps,
  valuesShown,
  type Field,
  type FieldStats,
  type RunData,
  type Slot,
} from "./model";
import { TallyPicker } from "./TallyPicker";
import { filterOf, idsAt, ruleText, setStance, stancesOf, type Stance, type Stances } from "./stance";

const STANCES: [Stance, string][] = [
  ["is", "is"],
  ["isNot", "is not"],
];

type PanelProps = {
  data: RunData;
  /** The selection the page shows, which a previewed proposal may change. */
  selection: AnalysisSelection | undefined;
  slot: Slot;
  title: string;
  includeDerived: boolean;
  /** The filter the editor opened on. */
  opened: AnalysisFilter | undefined;
  /** The filter as the member has chosen it, which the parent holds so its lines count it before Done. */
  working: AnalysisFilter | undefined;
  onWorking: (working: AnalysisFilter | undefined) => void;
  /** Done: the parent writes the working filter once. */
  onDone: () => void;
  onRemove?: () => void;
  /** Writes the selection's tally at once, from the value table's total column; without it the panel offers no total. */
  onTally?: (tally: string) => void;
};

/** What the editor says of when it saves. */
export const SAVE_RULE = "Done saves · Escape or choosing another part discards";

/** What the selection keeps once Done saves, through the count the Studies line reads: with nothing chosen, the
 *  selection as it stands. */
const PanelTotal = ({ data, selection, slot, opened, working, note }: Pick<PanelProps, "data" | "selection" | "slot"> & { opened: AnalysisFilter | undefined; working: AnalysisFilter | undefined; note?: string }) => {
  const placed = panelSelection(selection, slot, opened, working);
  const counts = selectionKeeps(data, placed);
  const derived = selectionLeftOut(data, placed);
  return (
    <p role="status" className="text-sm">
      {keepsText(counts, tallyWords(data, placed))}
      <span className="text-xs"> · whole selection</span>
      {derived.length > 0 && ` · Left out: ${derivedReason(derived)} ${derivedChange}`}
      {note && ` · ${note}`}
    </p>
  );
};

/** The editor a clause, a filter and **+ Add filter** open: the fields with their top values, and the chosen
 *  field's values, each is or is not. Choices change the working filter, which the parent holds; nothing is
 *  written until Done. */
export const FilterPanel = ({ data, selection, slot, title, includeDerived, opened, working, onWorking: setWorking, onDone, onRemove, onTally }: PanelProps) => {
  const [query, setQuery] = useState("");
  const [listed, setListed] = useState(false);

  const taken = useMemo(() => takenBy(selection, slot), [selection, slot]);
  const stats = useMemo(() => new Map(data.fields.map((field): [Field, FieldStats] => [field, statsOf(data, field, includeDerived)])), [data, includeDerived]);
  const needle = query.trim().toLowerCase();
  const readable = useMemo(() => readableBy(data, selection, slot), [data, selection, slot]);
  const groups = groupsOf(data.fields, taken, readable)
    .map((group) => ({ ...group, fields: group.fields.filter((field) => fieldMatches(field, stats.get(field)!, needle)) }))
    .filter((group) => group.fields.length > 0);
  const [name, setName] = useState(working?.field);
  const [stances, setStances] = useState<Stances>(() => stancesOf(working));
  const picked = name === undefined ? undefined : fieldOf(data, name);
  const unreadPicked = picked !== undefined && !readable(picked.name);
  const pickedStats = picked && stats.get(picked);
  const used = picked && usedBy(selection, slot, picked.name);
  // Counted once per picked field: a choice changes the working filter, which the counts leave out.
  const keeps = useMemo(() => (picked ? valueKeeps(data, selection, slot, picked) : []), [data, selection, slot, picked]);
  const refused = picked ? refusedOf(data, { field: picked.name, operator: AnalysisFilter_Operator.In, values: [...stances.keys()], acts: [] }) : [];
  const refusedIds = new Set(refused.map(({ id }) => id));
  const { shown, hidden } = picked ? valuesShown(keeps, [...stances.keys()], needle) : { shown: [], hidden: 0 };
  const listing = listed && hidden > 0;
  const tally = selection?.tally ?? "";
  /** With a total column, the table has no room for the stance column: its buttons sit under each value. */
  const stacked = tally !== "";

  const hold = (field: string, next: Stances) => {
    setStances(next);
    setWorking(filterOf(field, next));
  };
  const choose = (field: Field) => {
    if (name === field.name) return;
    setListed(false);
    setName(field.name);
    hold(field.name, opened?.field === field.name ? stancesOf(opened) : new Map());
  };
  const set = (id: string, stance: Stance | undefined) => {
    if (picked) hold(picked.name, setStance(data, picked.name, stances, id, stance));
  };
  const labelAt = (id: string) => (refusedIds.has(id) ? id : picked ? labelOf(data, picked, id) : id);
  const rule = ruleText(idsAt(stances, "is").map(labelAt), idsAt(stances, "isNot").map(labelAt));
  const note =
    picked && stances.size === 0 ? `No value chosen: Done ${slot.kind === "add" ? "adds no filter" : `leaves ${title} as it was`}` : undefined;

  return (
    <div className="@container flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <SearchInput aria-label="Field or value" value={query} onChange={setQuery} />
      <div className="grid min-h-0 grid-cols-1 gap-4 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex max-h-48 min-h-0 flex-col gap-3 overflow-y-auto @xl:max-h-[min(28rem,60vh)]" role="group" aria-label="Fields">
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold wrap-anywhere">{group.title}</h3>
              {group.reason && <p className="text-xs">{group.reason}</p>}
              <ul className="flex flex-col gap-1">
                {group.fields.map((field) => {
                  if (group.reason)
                    return (
                      <li key={field.name} className="rounded border border-dashed border-(--mc-hairline) p-2 text-sm wrap-anywhere">
                        {fieldName(data, field.name)}
                      </li>
                    );
                  const fieldStats = stats.get(field)!;
                  const sparse = isSparse(fieldStats.fill);
                  const on = name === field.name;
                  return (
                    <li key={field.name}>
                      <button
                        type="button"
                        aria-pressed={on}
                        data-sparse={sparse ? "" : undefined}
                        className={`flex w-full flex-col gap-1 rounded border border-(--mc-hairline) p-2 text-left ${on ? "bg-(--wb-code)" : ""} ${sparse ? "border-dashed bg-(--mc-grey-tint)" : ""}`}
                        onClick={() => choose(field)}
                      >
                        <span className="flex items-center gap-1 text-sm font-medium wrap-anywhere">
                          <KindIcon of="value" aria-hidden="true" className="size-3.5 shrink-0 text-(--mc-ink-secondary)" />
                          {fieldName(data, field.name)}
                        </span>
                        <span className="text-xs">
                          {fieldStats.fill !== undefined && filledText(fieldStats.fill)}
                          {field.derived ? " · derived" : ""}
                        </span>
                        <span className="text-xs wrap-anywhere">{topText(topValues(fieldStats, needle))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {groups.length === 0 && <p className="text-sm">No field matches.</p>}
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto @xl:max-h-[min(28rem,60vh)]">
          {picked && pickedStats && unreadPicked ? (
            <>
              <h3 className="text-sm font-semibold wrap-anywhere">{fieldName(data, picked.name)}</h3>
              <p className="text-sm">{unreadText(filterOf(picked.name, stances) ?? { field: picked.name, operator: AnalysisFilter_Operator.In, values: [], acts: [] }, slot.kind === "clause")}</p>
            </>
          ) : picked && pickedStats ? (
            <>
              <div className="flex flex-col gap-1">
                <h3 className="flex items-center gap-1 text-sm font-semibold wrap-anywhere">
                  <KindIcon of="value" aria-hidden="true" className="size-3.5 shrink-0 text-(--mc-ink-secondary)" />
                  {fieldName(data, picked.name)}
                </h3>
                {picked.description && <p className="text-xs wrap-anywhere">{picked.description}</p>}
              </div>
              {stances.size > 0 && (
                <ul aria-label="Chosen values" className="flex flex-wrap gap-1">
                  {[...stances].map(([id, stance]) => {
                    const text = `${stance === "is" ? "is" : "is not"} ${labelAt(id)}`;
                    return (
                      <li key={id}>
                        <Chip onRemove={() => set(id, undefined)} removeLabel="Remove">
                          {text}
                        </Chip>
                      </li>
                    );
                  })}
                </ul>
              )}
              {tally === "" && onTally && <TallyPicker data={data} tally="" onChange={onTally} />}
              <table aria-label={`${fieldName(data, picked.name)} values`} className="w-full table-fixed text-sm">
                <colgroup>
                  <col />
                  {!stacked && <col className="w-24" />}
                  <col className={stacked ? "w-12" : "w-14"} />
                  <col className={stacked ? "w-12" : "w-14"} />
                  {stacked && <col className="w-20" />}
                </colgroup>
                <thead>
                  <tr className="text-left text-xs">
                    <th scope="col">
                      <span className="sr-only">Value</span>
                    </th>
                    {!stacked && (
                      <th scope="col">
                        <span className="sr-only">Is or is not</span>
                      </th>
                    )}
                    <th scope="col" className="text-right">
                      Rows
                    </th>
                    <th scope="col" className="text-right">
                      Papers
                    </th>
                    {stacked && (
                      <th scope="col" className="text-right font-normal">
                        {onTally ? <TallyPicker data={data} tally={tally} onChange={onTally} /> : fieldName(data, tally)}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {refused.map(({ id }) => (
                    <tr key={id}>
                      <td className="py-1 wrap-anywhere">{id} · not in the list</td>
                      {!stacked && <td />}
                      <td />
                      <td />
                      {stacked && <td />}
                    </tr>
                  ))}
                  {(listing ? keepersFirst(keeps) : shown).map((value) => {
                    const label = labelOf(data, picked, value.id);
                    const stance = stances.get(value.id);
                    const other = used !== undefined && used.values.includes(value.id) && stance === undefined;
                    const empty = value.rows === 0;
                    const choice = (
                      <div role="group" aria-label={label} className="flex gap-1">
                        {STANCES.map(([kind, words]) => (
                          <button
                            key={kind}
                            type="button"
                            aria-pressed={stance === kind}
                            disabled={other}
                            className={`rounded border border-(--mc-hairline) px-1.5 text-xs ${stance === kind ? "bg-(--wb-code) font-semibold" : ""}`}
                            onClick={() => set(value.id, stance === kind ? undefined : kind)}
                          >
                            {words}
                          </button>
                        ))}
                      </div>
                    );
                    return (
                      <tr key={value.id} data-empty={empty ? "" : undefined} className={empty ? "text-(--mc-ink-secondary)" : undefined}>
                        <td className="py-1 wrap-anywhere">
                          {other ? `${label} · used by ${used.arm}` : label}
                          {empty && <span className="sr-only"> keeps no rows under the rest of the selection</span>}
                          {stacked && choice}
                        </td>
                        {!stacked && <td className="py-1">{choice}</td>}
                        <td className="py-1 text-right tabular-nums">{value.rows}</td>
                        <td className="py-1 text-right tabular-nums">{value.papers}</td>
                        {stacked && <td className="py-1 text-right tabular-nums">{value.total}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {hidden > 0 && (
                <p className="flex flex-wrap items-center gap-1 text-sm">
                  Values with no rows are {listing ? "shown" : "hidden"} ·
                  <Button
                    variant="text"
                    aria-expanded={listing}
                    aria-label={`${listing ? "Hide" : "Show"} ${hidden} ${hidden === 1 ? "value" : "values"} with no rows`}
                    onClick={() => setListed(!listing)}
                  >
                    {listing ? "Hide" : "Show"} {hidden}
                  </Button>
                </p>
              )}
              {pickedStats.unlisted.rows > 0 && <p className="text-sm">{unlistedText(pickedStats.unlisted)}</p>}
              {refused.map((value) => (
                <p key={value.id} className="text-sm">
                  {refusedText(value)}
                </p>
              ))}
            </>
          ) : (
            <p className="text-sm">Pick a field to see its values.</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--mc-hairline) pt-3">
        <div className="flex flex-col gap-1">
          {rule && <p className="text-sm">{rule}</p>}
          <PanelTotal data={data} selection={selection} slot={slot} opened={opened} working={working} note={note} />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs">{SAVE_RULE}</span>
          {onRemove && (
            <button
              type="button"
              className="text-sm underline"
              onClick={onRemove}
            >
              Remove filter
            </button>
          )}
          <Button onClick={onDone}>Done</Button>
        </div>
      </div>
    </div>
  );
};
