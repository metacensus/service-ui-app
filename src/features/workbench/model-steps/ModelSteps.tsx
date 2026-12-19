import { useState } from "react";
import { AnalysisMeasure_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisStep } from "@metacensus/library-api";
import { Button, Drawer, Notice, Popover, Prose } from "@metacensus/library-ui";
import { changeOf, Section, type SectionChat, type SectionProps } from "../shell/section";
import { MEASURE_PARAM, MEASURES, mismatches } from "../spec/measure";
import { askToChange, callOf, codeOf, quoteOf } from "./steps";

export const CAPTION = "Steps the agent chose. Click a step for why; ask to change it.";
export const NO_PLAN = "The agent sets these steps.";

/** One step: its call opens a popover with its why and what the member can do
 *  with it. View code closes the popover and opens the drawer, which leaves
 *  the page live. */
const Step = ({ step, position, chat }: { step: AnalysisStep; position: number; chat: SectionChat }) => {
  const [code, setCode] = useState(false);
  return (
    <div className="contents">
      <Popover trigger={<code className="text-left">{callOf(step)}</code>} variant="text" className="max-w-sm">
        {(close) => (
          <div className="flex flex-col gap-3 p-3">
            <Prose size="compact">
              <p>{step.why || "The agent has not said why."}</p>
            </Prose>
            <div className="flex flex-wrap gap-2">
              <Button size="compact" variant="secondary" onClick={() => chat.fill(askToChange(step, position))}>
                Ask to change
              </Button>
              <Button
                size="compact"
                variant="secondary"
                onClick={() => {
                  close();
                  setCode(true);
                }}
              >
                View code
              </Button>
              <Button size="compact" variant="secondary" onClick={() => chat.explain(quoteOf(step, position))}>
                Explain this
              </Button>
            </div>
          </div>
        )}
      </Popover>
      <Drawer open={code} onClose={() => setCode(false)} title={`Step ${position}`}>
        <pre className="text-sm whitespace-pre-wrap">
          <code>{codeOf(step)}</code>
        </pre>
      </Drawer>
    </div>
  );
};

const was = (call: string) => <span className="block text-xs">was {call}</span>;

/** The agent's half of the plan: each step as its call and parameters. The
 *  view already holds a previewed proposal's steps. One a proposal changes
 *  carries the change's kind in `data-proposed` and, where its call changes,
 *  the call it replaces beneath; one it removes follows the rest, shown only
 *  as what it was. At rest, `marks` dots what the live proposal touches and flashes what an
 *  Apply wrote. */
const ModelSteps = ({ view, spec, proposed, marks, chat }: SectionProps) => {
  const saved = spec.latest?.plan ?? [];
  const removed = saved.filter((step) => changeOf(proposed, AnalysisSpec_Part.Step, step.step)?.kind === AnalysisSpec_Change_Kind.Removed);
  const measure = view.content.selection?.measure ?? AnalysisMeasure_Kind.Unspecified;
  const apart = mismatches(view.content.plan, measure);
  const labelOf = (param: string | undefined) => MEASURES[(Object.keys(MEASURE_PARAM) as unknown as AnalysisMeasure_Kind[]).find((kind) => MEASURE_PARAM[kind] === param) ?? AnalysisMeasure_Kind.Unspecified];
  return (
    <Section title="Agent's model">
      <p className="text-sm">{CAPTION}</p>
      {apart.map(({ step, has, wants, known }) => (
        <Notice key={step} tone="alert">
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
        <ol className="flex list-inside list-decimal flex-col gap-1 text-sm">
          {view.content.plan.map((step, i) => {
            const change = changeOf(proposed, AnalysisSpec_Part.Step, step.step);
            const before = change && saved.find((s) => s.step === step.step);
            return (
              <li
                key={step.step}
                data-proposed={change?.kind}
                data-applied={changeOf(marks?.applied, AnalysisSpec_Part.Step, step.step) ? "" : undefined}
              >
                <Step step={step} position={i + 1} chat={chat} />
                {!change && changeOf(marks?.pending, AnalysisSpec_Part.Step, step.step) && (
                  <span role="img" aria-label="A proposal is pending" className="ml-2 inline-block size-2 rounded-full bg-(--wb-agent)" />
                )}
                {before && callOf(before) !== callOf(step) && was(callOf(before))}
              </li>
            );
          })}
          {removed.map((step) => (
            <li key={step.step} data-proposed={AnalysisSpec_Change_Kind.Removed} className="list-none">
              {was(callOf(step))}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
};

export default ModelSteps;
