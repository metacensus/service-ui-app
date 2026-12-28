import { Fragment, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AnalysisMeasure_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisCall, type AnalysisStep } from "@metacensus/library-api";
import { Button, Chip, Choice, Notice, Popover, Tooltip, sentenceOf, type SentencePiece } from "@metacensus/library-ui";
import { pulse } from "../chat/focused";
import { AgentMark } from "../your-data/AgentMark";
import { changeOf, type SectionChat, type SectionProps } from "../shell/section";
import { MEASURES, measureOfParam, mismatches } from "../spec/measure";
import type { RemovedParam, RemovedStep } from "../spec/authorship";
import { askToChange, callOf, paramNote, paramOf, paramOfPiece, planCode, quoteOf, removedNote, stepNote, type Changed } from "./steps";
import { useCalls } from "./useCalls";

export const CAPTION = "One sentence per step. Hover a step for the agent's reason, and a highlight for what the agent changed. Click a step to ask to change it or have it explained.";
export const NO_PLAN = "The agent sets these steps.";

/** What marks the agent's hand: a step it set, and a parameter it changed within one. */
const AGENT_STEP = "border-l-2 border-(--wb-agent) pl-1";
const AGENT_PARAM = "rounded bg-(--wb-agent) px-1 text-(--mc-ink-on-agent)";

const VIEWS = [
  { value: "readable", label: "Readable" },
  { value: "calls", label: "Calls" },
];

/** A step's sentence: words, filled values in code, and a chip naming an earlier step. The word before a chip travels with it in
 *  one unbroken span, so the chip never starts a line. A step the registry has no sentence for, which reads as its call, shows the call as written. The words of a parameter
 *  in `changed` carry the agent's highlight. */
const Sentence = ({ pieces, step, changed }: { pieces: readonly SentencePiece[]; step: AnalysisStep; changed: ReadonlySet<string> }) => {
  if (pieces.length === 1 && pieces[0]!.kind === "text" && pieces[0]!.text === step.call)
    return (
      <code className="break-all">
        <CallText step={step} changed={step.params.filter((p) => changed.has(p.name)).map((param) => ({ param }))} />
      </code>
    );
  const words = pieces.map((piece, i) => {
    const of = paramOfPiece(step, piece);
    const marked = of !== undefined && changed.has(of);
    const mark = (node: ReactNode) =>
      marked ? (
        <span key={i} className={AGENT_PARAM} data-agent-param={of}>
          {node}
        </span>
      ) : (
        <Fragment key={i}>{node}</Fragment>
      );
    const next = pieces[i + 1];
    const chipOf = (to: Extract<SentencePiece, { kind: "step" }>) => {
      const chip = <Chip family="grey">step {to.position}</Chip>;
      const named = paramOfPiece(step, to);
      return named !== undefined && changed.has(named) ? (
        <span className={AGENT_PARAM} data-agent-param={named}>
          {chip}
        </span>
      ) : (
        chip
      );
    };
    if (piece.kind === "value") return mark(piece.text);
    if (piece.kind === "step") return pieces[i - 1]?.kind === "text" ? null : <Fragment key={i}>{chipOf(piece)}</Fragment>;
    if (next?.kind !== "step") return piece.text;
    const cut = piece.text.lastIndexOf(" ", piece.text.length - 2) + 1;
    return (
      <Fragment key={i}>
        {piece.text.slice(0, cut)}
        <span className="whitespace-nowrap">
          {piece.text.slice(cut)}
          {chipOf(next)}
        </span>
      </Fragment>
    );
  });
  return [...words, "."];
};

/** The button a step's sentence opens its popover from, with `note` in a tooltip on hover and focus where there is one. */
const Opener = ({ note, ...props }: { note?: string } & ComponentProps<"button">) => {
  const button = <button type="button" {...props} className="mc-button mc-button-text min-w-0 text-left whitespace-normal" />;
  return note ? <Tooltip label={note}>{button}</Tooltip> : button;
};

/** One step: its sentence opens a popover with what the member can do with it. `note` is what its hover says. */
const Step = ({ step, plan, calls, position, chat, changed, note }: { step: AnalysisStep; plan: readonly AnalysisStep[]; calls: readonly AnalysisCall[]; position: number; chat: SectionChat; changed: ReadonlySet<string>; note: string | undefined }) => {
  const named = useId();
  return (
    <Popover
      opener={
        <Opener note={note} aria-labelledby={named}>
          <span id={named}>
            <Sentence pieces={sentenceOf(plan, step, calls)} step={step} changed={changed} />
          </span>
        </Opener>
      }
      label={`Step ${position}`}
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
};

/** A step's call as written, `pool(method=random_effects)`, its `changed` parameters marked, each with its tooltip where `plan` is given. */
const CallText = ({ step, changed, plan, calls = [] }: { step: AnalysisStep; changed: readonly Changed[]; plan?: readonly AnalysisStep[]; calls?: readonly AnalysisCall[] }) => (
  <>
    {step.call}(
    {step.params.map((p, i) => (
      <Fragment key={p.name}>
        {i > 0 && ", "}
        {changed.some((c) => c.param === p) ? (
          plan ? (
            <Tooltip label={paramNote(plan, step, calls, changed.find((c) => c.param === p)!)}>
              <span role="group" tabIndex={0} className={AGENT_PARAM} data-agent-param={p.name}>
                {paramOf(p)}
              </span>
            </Tooltip>
          ) : (
            <span className={AGENT_PARAM} data-agent-param={p.name}>
              {paramOf(p)}
            </span>
          )
        ) : (
          paramOf(p)
        )}
      </Fragment>
    ))}
    )
  </>
);

/** A step as one line of Calls, `s3 = pool(method=random_effects)`; a step the agent set has a tooltip on its name. */
const CallLine = ({ step, plan, calls, changed, removed }: { step: AnalysisStep; plan: readonly AnalysisStep[]; calls: readonly AnalysisCall[]; changed: readonly Changed[] | undefined; removed: readonly RemovedParam[] }) => {
  const marked = changed !== undefined || removed.length > 0;
  const note = marked ? stepNote(plan, step, calls, changed, removed, "call") : undefined;
  const name = note ? (
    <Tooltip label={note}>
      <span role="group" tabIndex={0}>
        {step.step}
      </span>
    </Tooltip>
  ) : (
    step.step
  );
  return (
    <span className={marked ? AGENT_STEP : undefined} data-agent-step={marked ? step.step : undefined}>
      {name} = <CallText step={step} changed={changed ?? []} plan={plan} calls={calls} />
    </span>
  );
};

/** The small marker a step the agent removed leaves where it was, drawn as the highlight of a step the agent set, with the step and its reason on hover. */
const Gone = ({ removed }: { removed: RemovedStep }) => (
  <Tooltip label={removedNote(removed)}>
    <span role="group" tabIndex={0} className="inline-block h-2 w-6 rounded align-middle bg-(--wb-agent)" data-agent-removed={removed.step.step} />
  </Tooltip>
);

/** The marker of a removed step as a row of Readable, under the step it followed. */
const GoneRow = ({ removed }: { removed: RemovedStep }) => (
  <li className="grid list-none grid-cols-[20px_1fr] gap-x-1">
    <span className="col-start-2">
      <Gone removed={removed} />
    </span>
  </li>
);

const was = (call: string) => <span className="col-start-2 block text-xs break-all">was {call}</span>;

/** The agent's half of the plan, as Readable sentences or as Calls, the plan as written. The
 *  view already holds a previewed proposal's steps. One a proposal changes
 *  carries the change's kind in `data-proposed` and, where its call changes,
 *  the call it replaces beneath; one it removes follows the rest, shown only
 *  as what it was. At rest, `marks` dots what the live proposal touches. */
const ModelSteps = ({ view, spec, proposed, marks, chat }: SectionProps) => {
  const saved = spec.latest?.plan ?? [];
  const removed = saved.filter((step) => changeOf(proposed, AnalysisSpec_Part.Step, step.step)?.kind === AnalysisSpec_Change_Kind.Removed);
  const id = useId();
  const [shown, setShown] = useState("readable");
  const measure = view.content.selection?.measure ?? AnalysisMeasure_Kind.Unspecified;
  const apart = mismatches(view.content.plan, measure);
  const heading = useRef<HTMLDivElement>(null);
  const calls = useCalls();
  /** The steps the agent set or took a parameter from, each with the parameters it changed and removed, whose marks the walk of each parameter answers, so a member's later edit of one clears only that one. `changed` is undefined for a step the agent only removed a parameter of. A step a proposal changes shows that proposal instead. */
  const set = new Map(
    view.content.plan.flatMap((step) => {
      if (changeOf(proposed, AnalysisSpec_Part.Step, step.step)) return [];
      const whole = marks?.set?.(AnalysisSpec_Part.Step, step.step);
      const params = step.params.flatMap((param) => {
        const by = marks?.set?.(AnalysisSpec_Part.Step, step.step, param.name);
        return by ? [{ param, why: by.why, revision: by.revision, by: by.by }] : [];
      });
      const gone = marks?.removed?.params(step.step) ?? [];
      const newest = [...(whole ? [whole] : []), ...params, ...gone].sort((a, b) => b.revision - a.revision)[0];
      const changed = whole || params.length > 0 ? params.map(({ param, why }): Changed => (why ? { param, why } : { param })) : undefined;
      return newest ? [[step.step, { revision: newest.revision, by: newest.by, changed, removed: gone }] as const] : [];
    }),
  );
  /** The steps the agent removed, each after the step it followed. */
  const gone = marks?.removed?.steps ?? [];
  const goneAfter = (after: string | undefined) => gone.filter((g) => g.after === after);
  /** The mark beside the heading names the latest revision that set a step. */
  const newest = [...set.values(), ...gone].sort((a, b) => b.revision - a.revision)[0];
  const labelOf = (param: string | undefined) => MEASURES[measureOfParam(param)];
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div ref={heading} className="flex items-center gap-2">
        <h3 id={id} className="text-base font-semibold">
          Model
        </h3>
        {newest && (
          <AgentMark
            revision={newest.revision}
            by={newest.by}
            label={`Set by the agent, in rev ${newest.revision}`}
            onAsk={() => {
              if (heading.current) pulse(heading.current);
              chat.explain({ element: "Agent's model", text: planCode(view.content.plan) });
            }}
          />
        )}
      </div>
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
      {view.content.plan.length + removed.length + gone.length === 0 ? (
        <p className="text-sm">{NO_PLAN}</p>
      ) : (
        <>
          <Choice look="segments" label="Show steps as" options={VIEWS} value={shown} onChange={setShown} />
          {shown === "calls" ? (
            <pre tabIndex={0} aria-label="Calls" className="overflow-x-auto text-sm whitespace-pre">
              <code>
                {goneAfter(undefined).map((g) => (
                  <Fragment key={g.step.step}>
                    <Gone removed={g} />
                    {"\n"}
                  </Fragment>
                ))}
                {view.content.plan.map((step, i) => (
                  <Fragment key={step.step}>
                    {i > 0 && "\n"}
                    <CallLine step={step} plan={view.content.plan} calls={calls} changed={set.get(step.step)?.changed} removed={set.get(step.step)?.removed ?? []} />
                    {goneAfter(step.step).map((g) => (
                      <Fragment key={g.step.step}>
                        {"\n"}
                        <Gone removed={g} />
                      </Fragment>
                    ))}
                  </Fragment>
                ))}
              </code>
            </pre>
          ) : (
            <ol className="flex flex-col gap-2 text-sm">
              {goneAfter(undefined).map((g) => (
                <GoneRow key={g.step.step} removed={g} />
              ))}
              {view.content.plan.map((step, i) => {
                const change = changeOf(proposed, AnalysisSpec_Part.Step, step.step);
                const before = change && saved.find((s) => s.step === step.step);
                const agent = set.get(step.step);
                return (
                  <Fragment key={step.step}>
                    <li
                      className={agent ? `grid list-none grid-cols-[20px_1fr] gap-x-1 ${AGENT_STEP}` : "grid list-none grid-cols-[20px_1fr] gap-x-1"}
                      data-proposed={change?.kind}
                      data-agent-step={agent ? step.step : undefined}
                    >
                      <span className="text-right">{i + 1}.</span>
                      <div className="[&>button]:h-auto [&>button]:max-w-full [&>button]:p-0">
                        <Step step={step} plan={view.content.plan} calls={calls} position={i + 1} chat={chat} changed={new Set(agent?.changed?.map(({ param }) => param.name))} note={stepNote(view.content.plan, step, calls, agent?.changed, agent?.removed)} />
                        {!change && changeOf(marks?.pending, AnalysisSpec_Part.Step, step.step) && (
                          <span role="img" aria-label="A proposal is pending" className="ml-2 inline-block size-2 rounded-full bg-(--wb-agent)" />
                        )}
                      </div>
                      {before && callOf(before) !== callOf(step) && was(callOf(before))}
                    </li>
                    {goneAfter(step.step).map((g) => (
                      <GoneRow key={g.step.step} removed={g} />
                    ))}
                  </Fragment>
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
