import { useId, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { AnalysisMeasure_Kind, AnalysisSpec_Part, type AnalysisSelection } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import { MEASURES } from "../spec/measure";
import { PART_NAMES } from "../spec/parts";
import { countsText } from "./CountsPicker";
import { InfoTip } from "./InfoTip";
import { PartLine, type PartLineProps } from "./PartLine";
import { CLAUSES, FILTERS_INFO, QUESTION_INFO, STALE_LINE, VALUES, armKeeps, armText, chosenKey, fieldName, filterText, sameChosen, tallyWords, type Chosen, type RunData } from "./model";

const MEASURE = PART_NAMES[AnalysisSpec_Part.Measure];
const COUNTS = PART_NAMES[AnalysisSpec_Part.Counts];
const VALUES_LABEL = PART_NAMES[AnalysisSpec_Part.Derived];
const TALLY = PART_NAMES[AnalysisSpec_Part.Tally];

/** The tally as a line says it: the field's words, or none. */
const tallyLine = (data: RunData | undefined, selection: AnalysisSelection | undefined) => tallyWords(data, selection) ?? "Not set";

/** What a line says of a field the analysis cannot read with the question. */
const UNREAD_LINE = "Can't be read with this question";

/** What a line says of the field it names: the run no longer holds it, or the analysis cannot read it. */
const cautionOf = (field: string, stale: ReadonlySet<string>, unread: ReadonlySet<string>) => (stale.has(field) ? STALE_LINE : unread.has(field) ? UNREAD_LINE : undefined);

const Group = ({ name, status, info, children }: { name: string; status?: string; info?: string; children: ReactNode }) => {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-name`} aria-describedby={status ? `${id}-status` : undefined} className="min-w-0">
      <h3 className="mb-1 flex items-center gap-1 text-xs font-semibold text-muted-foreground">
        <span>
          <span id={`${id}-name`}>{name}</span>
          {status && (
            <>
              {" · "}
              <span id={`${id}-status`}>{status}</span>
            </>
          )}
        </span>
        {info && <InfoTip text={info} />}
      </h3>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  );
};

export type PartsListProps = {
  data: RunData | undefined;
  /** The selection the page shows. */
  selection: AnalysisSelection | undefined;
  /** The selection the lines count: the one the open editor would save, or else `selection`. */
  shown: AnalysisSelection | undefined;
  /** The saved selection, which a proposal's `was` reads. */
  was: AnalysisSelection | undefined;
  ready: boolean;
  unread: ReadonlySet<string>;
  /** The names of the fields the run's frame does not hold. */
  stale: ReadonlySet<string>;
  chosen: Chosen | undefined;
  onChoose: (chosen: Chosen) => void;
  /** Set while a proposal changes the part: what it was. */
  proposed: (part: AnalysisSpec_Part, key: string, before: string) => { was: string } | undefined;
  /** What marks the part at rest. */
  rest: (part: AnalysisSpec_Part, key?: string) => { pending: boolean };
  /** The agent's mark on the part, when the agent set it: `text` says the part as the line does, over a selection. */
  agent: (part: AnalysisSpec_Part, key: string, text: (selection: AnalysisSelection | undefined) => string) => ReactNode;
  /** The Counts line's id, which Run's Go to Counts points to. */
  countsId: string;
};

/** The three groups of parts, one line each. */
export const PartsList = ({ data, selection, shown, was, ready, unread, stale, chosen, onChoose, proposed, rest, agent, countsId }: PartsListProps) => {
  const filters = selection?.filters ?? [];
  const line = (key: Chosen, props: Omit<PartLineProps, "partKey" | "chosen" | "onChoose">) => (
    <PartLine key={chosenKey(key)} partKey={chosenKey(key)} chosen={sameChosen(chosen, key)} onChoose={() => onChoose(key)} {...props} />
  );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Group name="The question" status={ready ? "ready" : "all four needed to run"} info={QUESTION_INFO}>
        {CLAUSES.map(([key, label, part]) => {
          const filter = selection?.[key];
          return line(
            { kind: "clause", clause: key },
            {
              label,
              value: filterText(data, filter),
              keeps: data && filter && key !== "outcome" ? armText(armKeeps(data, shown, key), tallyWords(data, shown)) : undefined,
              caution: filter && cautionOf(filter.field, stale, unread),
              proposed: proposed(part, "", filterText(data, was?.[key])),
              mark: agent(part, "", (selection) => filterText(data, selection?.[key])),
              ...rest(part),
            },
          );
        })}
        {line(
          { kind: "measure" },
          {
            label: MEASURE,
            value: MEASURES[selection?.measure ?? AnalysisMeasure_Kind.Unspecified],
            proposed: proposed(AnalysisSpec_Part.Measure, "", MEASURES[was?.measure ?? AnalysisMeasure_Kind.Unspecified]),
            mark: agent(AnalysisSpec_Part.Measure, "", (selection) => MEASURES[selection?.measure ?? AnalysisMeasure_Kind.Unspecified]),
            ...rest(AnalysisSpec_Part.Measure),
          },
        )}
      </Group>
      <Group name="Filters" status="optional" info={FILTERS_INFO}>
        {filters.length === 0 && !data && <li className="px-2 text-sm">No filters</li>}
        {filters.map((filter) =>
          line(
            { kind: "filter", field: filter.field },
            {
              label: fieldName(data, filter.field),
              value: filterText(data, filter),
              caution: cautionOf(filter.field, stale, unread),
              proposed: proposed(AnalysisSpec_Part.Filter, filter.field, filterText(data, was?.filters.find((before) => before.field === filter.field))),
              mark: agent(AnalysisSpec_Part.Filter, filter.field, (selection) => filterText(data, selection?.filters.find((before) => before.field === filter.field))),
              ...rest(AnalysisSpec_Part.Filter, filter.field),
            },
          ),
        )}
        {data && (
          <li className="px-2 pt-1">
            <Button variant="secondary" aria-pressed={chosen?.kind === "add"} onClick={() => onChoose({ kind: "add" })}>
              <Plus aria-hidden className="size-4" /> Add filter
            </Button>
          </li>
        )}
      </Group>
      <Group name="Reading">
        {line(
          { kind: "counts" },
          {
            id: countsId,
            label: COUNTS,
            value: countsText(selection?.counts),
            caution: selection?.counts && [selection.counts.events, selection.counts.total].some((field) => stale.has(field)) ? STALE_LINE : undefined,
            proposed: proposed(AnalysisSpec_Part.Counts, "", countsText(was?.counts)),
            mark: agent(AnalysisSpec_Part.Counts, "", (selection) => countsText(selection?.counts)),
            ...rest(AnalysisSpec_Part.Counts),
          },
        )}
        {line(
          { kind: "values" },
          {
            label: VALUES_LABEL,
            value: VALUES[selection?.includeDerived ? "derived" : "reported"],
            proposed: proposed(AnalysisSpec_Part.Derived, "", VALUES[was?.includeDerived ? "derived" : "reported"]),
            mark: agent(AnalysisSpec_Part.Derived, "", (selection) => VALUES[selection?.includeDerived ? "derived" : "reported"]),
            ...rest(AnalysisSpec_Part.Derived),
          },
        )}
        {line(
          { kind: "tally" },
          {
            label: TALLY,
            value: tallyLine(data, selection),
            proposed: proposed(AnalysisSpec_Part.Tally, "", tallyLine(data, was)),
            mark: agent(AnalysisSpec_Part.Tally, "", (selection) => tallyLine(data, selection)),
            ...rest(AnalysisSpec_Part.Tally),
          },
        )}
      </Group>
    </div>
  );
};
