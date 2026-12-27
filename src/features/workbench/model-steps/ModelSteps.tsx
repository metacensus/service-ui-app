import { Fragment, useId, useState } from "react";
import { AnalysisMeasure_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisStep } from "@metacensus/library-api";
import { Button, Chip, Choice, Notice, Popover } from "@metacensus/library-ui";
import { changeOf, type SectionChat, type SectionProps } from "../shell/section";
import { MEASURES, measureOfParam, mismatches } from "../spec/measure";
import { sentenceOf, type Part } from "./sentences";
import { askToChange, callOf, planCode, quoteOf } from "./steps";

export const CAPTION = "One sentence per step, with the agent's why beneath. Click a step to ask to change it or have it explained.";
export const NO_PLAN = "The agent sets these steps.";

const VIEWS = [
  { value: "readable", label: "Readable" },
  { value: "calls", label: "Calls" },
];

/** A step's sentence: words, values in code, and a chip naming an earlier step. The word before a chip travels with it in
 *  one unbroken span, so the chip never starts a line. A step with no sentence reads as its call. */
const Sentence = ({ parts, fallback }: { parts: readonly Part[] | undefined; fallback: string }) => {
  if (!parts) return <code className="break-all">{fallback}</code>;
  return parts.map((part, i) => {
    if ("text" in part) {
      const next = parts[i + 1];
      if (!next || !("ref" in next)) return part.text;
      const cut = part.text.lastIndexOf(" ", part.text.length - 2) + 1;
      return (
        <Fragment key={i}>
          {part.text.slice(0, cut)}
          <span className="whitespace-nowrap">
            {part.text.slice(cut)}
            <Chip family="grey">step {next.ref}</Chip>
          </span>
        </Fragment>
      );
    }
    if ("code" in part) return <code key={i} className="break-all">{part.code}</code>;
    return null;
  });
};

/** One step: its sentence opens a popover with what the member can do with it. */
const Step = ({ step, plan, position, chat }: { step: AnalysisStep; plan: readonly AnalysisStep[]; position: number; chat: SectionChat }) => (
  <Popover
    trigger={<span className="min-w-0 text-left whitespace-normal"><Sentence parts={sentenceOf(plan, step)} fallback={callOf(step)} /></span>}
    variant="text"
    className="max-w-sm"
  >
    <div className="flex flex-wrap gap-2 p-3">
      <Button size="compact" variant="secondary" onClick={() => chat.fill(askToChange(step, position))}>
        Ask to change
      </Button>
      <Button size="compact" variant="secondary" onClick={() => chat.explain(quoteOf(step, position))}>
        Explain this
      </Button>
    </div>
  </Popover>
);

const was = (call: string) => <span className="col-start-2 block text-xs break-all">was {call}</span>;

/** The agent's half of the plan, as Readable sentences or as Calls, the plan as written. The
 *  view already holds a previewed proposal's steps. One a proposal changes
 *  carries the change's kind in `data-proposed` and, where its call changes,
 *  the call it replaces beneath; one it removes follows the rest, shown only
 *  as what it was. At rest, `marks` dots what the live proposal touches and flashes what an
 *  Apply wrote. */
const ModelSteps = ({ view, spec, proposed, marks, chat }: SectionProps) => {
  const saved = spec.latest?.plan ?? [];
  const removed = saved.filter((step) => changeOf(proposed, AnalysisSpec_Part.Step, step.step)?.kind === AnalysisSpec_Change_Kind.Removed);
  const id = useId();
  const [shown, setShown] = useState("readable");
  const measure = view.content.selection?.measure ?? AnalysisMeasure_Kind.Unspecified;
  const apart = mismatches(view.content.plan, measure);
  const labelOf = (param: string | undefined) => MEASURES[measureOfParam(param)];
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h3 id={id} className="text-base font-semibold">
        Model
      </h3>
      <p className="text-sm">{CAPTION}</p>
      {apart.map(({ step, has, wants, known }) => (
        <Notice key={step} tone="problem">
          {known
            ? `Step ${step} computes ${labelOf(has)}, but the Measure is ${MEASURES[measure]}. A run will fail until they match. Ask the agent to change the step, or set the Measure under Your data to match.`
            : has === undefined
              ? `Step ${step} names no measure, so a run will fail until it names one. Ask the agent to name ${MEASURES[measure]}.`
              : `Step ${step} names a measure the app does not know, ${has}, so a run will fail until it names one. Ask the agent to change the step to ${labelOf(wants)}.`}
        </Notice>
      ))}
      {view.content.plan.length + removed.length === 0 ? (
        <p className="text-sm">{NO_PLAN}</p>
      ) : (
        <>
          <Choice look="segments" label="Show steps as" options={VIEWS} value={shown} onChange={setShown} />
          {shown === "calls" ? (
            <pre tabIndex={0} aria-label="Calls" className="overflow-x-auto text-sm whitespace-pre">
              <code>{planCode(view.content.plan)}</code>
            </pre>
          ) : (
            <ol className="flex flex-col gap-2 text-sm">
              {view.content.plan.map((step, i) => {
                const change = changeOf(proposed, AnalysisSpec_Part.Step, step.step);
                const before = change && saved.find((s) => s.step === step.step);
                return (
                  <li
                    key={step.step}
                    className="grid list-none grid-cols-[20px_1fr] gap-x-1"
                    data-proposed={change?.kind}
                    data-applied={changeOf(marks?.applied, AnalysisSpec_Part.Step, step.step) ? "" : undefined}
                  >
                    <span className="text-right">{i + 1}.</span>
                    <div className="[&>button]:h-auto [&>button]:max-w-full [&>button]:p-0">
                      <Step step={step} plan={view.content.plan} position={i + 1} chat={chat} />
                      {!change && changeOf(marks?.pending, AnalysisSpec_Part.Step, step.step) && (
                        <span role="img" aria-label="A proposal is pending" className="ml-2 inline-block size-2 rounded-full bg-(--wb-agent)" />
                      )}
                    </div>
                    {step.why && <p className="col-start-2 text-[13px]">{step.why}</p>}
                    {before && callOf(before) !== callOf(step) && was(callOf(before))}
                  </li>
                );
              })}
              {removed.map((step) => (
                <li key={step.step} data-proposed={AnalysisSpec_Change_Kind.Removed} className="grid list-none grid-cols-[20px_1fr] gap-x-1">
                  {was(callOf(step))}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
};

export default ModelSteps;
