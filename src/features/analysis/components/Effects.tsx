import { Field, ForestPlot, Label, runEntities, Select } from "@metacensus/library-ui";
import type { Run } from "@metacensus/library-api";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { analysisSearch } from "../model/place";
import { useRunTerms } from "@/features/extraction";
import {
  effects,
  numericFields,
  type Agreement,
  type EffectFields,
  type LeftOut,
  type PaperResult,
  UNREAD_PAPER,
} from "../model/findings";

const SCALES = { log: "Log", linear: "Linear" } as const;

function Picker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <Label>{label}</Label>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const why = ({ reason, field }: LeftOut, entity: string) =>
  ({
    ...UNREAD_PAPER,
    "no-row": `It holds no ${entity} row.`,
    missing: `Its ${field} has no value.`,
    rejected: `A member rejected its ${field}.`,
    unsettled: `The extractors disagree on its ${field}, and no member has settled it.`,
  })[reason];

export default function Effects({ topicId, run, papers, agreed }: { topicId: string; run: Run; papers: readonly PaperResult[]; agreed: Agreement }) {
  const navigate = useNavigate();
  const search = analysisSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const { entity = "", estimate = "", lower = "", upper = "", scale = "log" } = search;
  // A key left empty, or the default scale, leaves the address.
  const set = (key: "entity" | "estimate" | "lower" | "upper" | "scale", value: string) =>
    void navigate({
      to: ".",
      replace: true,
      resetScroll: false,
      search: (prev: Record<string, unknown>) => {
        const { [key]: _, ...rest } = prev;
        return value === "" || (key === "scale" && value === "log") ? rest : { ...rest, [key]: value };
      },
    } as never);
  const { terms } = useRunTerms(topicId, run);
  const entities = runEntities(run);
  const fieldsOf = numericFields(entities, entity);
  const held = (field: string) => (fieldsOf.includes(field) ? field : "");
  const fields: EffectFields = {
    entity: entities.some((e) => e.name === entity) ? entity : "",
    estimate: held(estimate),
    lower: held(lower),
    upper: held(upper),
  };
  const keyFields = entities.find((e) => e.name === fields.entity)?.key ?? [];
  const plotted = Object.values(fields).every(Boolean) ? effects(papers, fields, agreed, keyFields, terms) : undefined;
  const plotScale = scale === "linear" ? "linear" : "log";

  return (
    <section aria-labelledby="found-effects" className="flex flex-col gap-4">
      <h3 id="found-effects" className="font-bold">
        Effects the extractors agree on
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Picker label="Entity" value={fields.entity} options={entities.map((e) => e.name)} onChange={(value) => set("entity", value)} />
        <Picker label="Estimate" value={fields.estimate} options={fieldsOf} onChange={(value) => set("estimate", value)} />
        <Picker label="Lower bound" value={fields.lower} options={fieldsOf} onChange={(value) => set("lower", value)} />
        <Picker label="Upper bound" value={fields.upper} options={fieldsOf} onChange={(value) => set("upper", value)} />
        <Field>
          <Label>Scale</Label>
          <Select value={plotScale} onChange={(event) => set("scale", event.target.value)}>
            {Object.entries(SCALES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {!plotted ? (
        <p className="text-sm text-muted-foreground">
          The run does not say which fields hold an effect. Choose the entity, then its estimate and the bounds of its interval.
        </p>
      ) : (
        <>
          {plotted.rows.length === 0 ? (
            <p>No paper holds an effect the extractors agree on in these fields.</p>
          ) : (
            <div className="overflow-x-auto">
              <ForestPlot
                label={`${fields.estimate} by paper`}
                measure={fields.estimate}
                studies={plotted.rows}
                scale={plotScale}
              />
            </div>
          )}
          {plotted.leftOut.length > 0 && (
            <div>
              <h4 className="font-semibold">Left out</h4>
              <ul className="mt-2 list-disc pl-6">
                {plotted.leftOut.map((out) => (
                  <li key={out.key}>
                    {out.label}: {why(out, fields.entity)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
